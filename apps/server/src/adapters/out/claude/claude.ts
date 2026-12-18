// Adaptador de salida: Claude con el Agent SDK y el token del plan (CLAUDE_CODE_OAUTH_TOKEN).
// Cada llamada es un chat aislado: sin herramientas, un solo turno, el prompt de sistema propio (no
// el de Claude Code), sin leer configuración del disco (ni el CLAUDE.md ni la configuración
// personal de Johan) y sin guardar la sesión. El modelo, el esfuerzo y el respaldo vienen de
// data/modelos.json; de cada llamada se devuelven los tokens que reporta el SDK por modelo.
import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { createSdkMcpServer, query, tool, type HookCallback, type Options, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { ErrorAccesoIA, HERRAMIENTA_CONSULTAR, HERRAMIENTA_EJECUTAR, type ConsumoModelo, type LlamadaIA, type PuertoIA, type RespuestaIA } from '../../../ports/modelo-ia';
import { PARTES_CORRIDA, type ParteCorrida } from '../../../domain/ia/trabajo';

/** Turnos del chat con la consulta: pedir una o dos partes de una corrida y responder. */
const TURNOS_CONSULTA = 4;

/** Errores del SDK que dicen que el token no sirve (no la red ni un límite de uso). */
const ERRORES_DE_ACCESO = new Set(['authentication_failed', 'oauth_org_not_allowed', 'account_on_hold', 'billing_error']);
const PARECE_DE_ACCESO = /authenticat|oauth|invalid (api key|token|x-api-key)|401|unauthorized|token (expired|revoked)/i;

/** Huella del token: identifica si cambió sin guardarlo ni mostrarlo. */
export const huellaTokenClaude = (token: string, secreto: string) => createHmac('sha256', secreto).update(token).digest('hex').slice(0, 12);

/**
 * Entorno del proceso de Claude Code: el del servidor sin ninguna credencial ni ajuste de
 * Anthropic (ANTHROPIC_API_KEY tendría prioridad sobre el token), con el token del plan y una
 * carpeta de configuración propia, para no leer la de Johan.
 */
export function entornoAislado(base: NodeJS.ProcessEnv, token: string, carpetaConfig: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) {
    if (v === undefined || k.startsWith('ANTHROPIC_') || k.startsWith('CLAUDE_')) continue;
    env[k] = v;
  }
  env.CLAUDE_CODE_OAUTH_TOKEN = token;
  env.CLAUDE_CONFIG_DIR = carpetaConfig;
  // Cada llamada es un chat de un turno: sin la llamada en segundo plano al modelo rápido que
  // genera el título de la sesión ni el tráfico no esencial (gastaban casi lo mismo que la respuesta).
  env.CLAUDE_CODE_DISABLE_TERMINAL_TITLE = '1';
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = '1';
  return env;
}

export { HERRAMIENTA_EJECUTAR };

/** Herramientas de archivos y el campo donde llevan su ruta. */
const CAMPO_RUTA: Record<string, string> = { Read: 'file_path', Write: 'file_path', Edit: 'file_path', NotebookEdit: 'notebook_path', Grep: 'path', Glob: 'path' };

/**
 * Si un paso puede usar una herramienta con esa entrada: null si puede, o el motivo si no. Solo las
 * herramientas del paso, y las de archivos solo dentro de su carpeta (la copia del repositorio).
 */
export function rutaDeHerramienta(herramienta: string, entrada: Record<string, unknown>, carpeta: string, permitidas: string[] = ['Read', 'Grep', 'Glob']): string | null {
  if (!permitidas.includes(herramienta)) return `La herramienta ${herramienta} no está permitida en este paso.`;
  const rutas: string[] = [];
  const campo = CAMPO_RUTA[herramienta];
  if (campo && typeof entrada[campo] === 'string') rutas.push(entrada[campo]);
  // Un patrón de Glob con ruta absoluta también puede salir de la carpeta.
  if (herramienta === 'Glob' && typeof entrada.pattern === 'string' && isAbsolute(entrada.pattern)) rutas.push(entrada.pattern.replace(/[*?[{].*$/, ''));
  const base = resolve(carpeta);
  for (const r of rutas) {
    const rel = relative(base, resolve(base, r));
    if (rel.startsWith('..') || isAbsolute(rel)) return `No puedes usar ${herramienta} fuera de la carpeta de la corrida.`;
  }
  return null;
}

/** Opciones del SDK para una llamada: el chat aislado que pide la fase 9, o un paso de carril. */
export function opcionesDe(llamada: LlamadaIA, { env, cwd, streaming }: { env: Record<string, string>; cwd: string; streaming: boolean }): Options {
  const { modelo, esfuerzo, respaldo } = llamada.modelo;
  const opciones: Options = {
    systemPrompt: llamada.sistema,
    model: modelo,
    effort: esfuerzo,
    tools: [],
    maxTurns: 1,
    settingSources: [],
    persistSession: false,
    includePartialMessages: streaming,
    cwd,
    env,
  };
  const consultar = llamada.consultarCorrida;
  if (consultar && !llamada.herramientas) {
    // Chat y juntas: una sola herramienta propia, de solo lectura, que lee una corrida de la base.
    opciones.mcpServers = {
      fabrica: createSdkMcpServer({
        name: 'fabrica',
        tools: [tool('consultar_corrida', 'Lee el detalle real de una corrida de la fábrica: resumen (pedido y todos los pasos con archivos y commits), brief, spec, diseño, plan técnico o PR. Úsala cuando Johan pregunte por algo de una corrida que no esté en <tu_trabajo>. Solo lee; no cambia nada.',
          {
            corrida: z.string().min(1).describe('El id de la corrida, por ejemplo c-6 (está en <tu_trabajo>)'),
            parte: z.enum(PARTES_CORRIDA as [ParteCorrida, ...ParteCorrida[]]).describe('Qué leer: resumen, brief, spec, diseno, plan o pr'),
          },
          async ({ corrida, parte }) => ({ content: [{ type: 'text' as const, text: await consultar(corrida, parte) }] }))],
      }),
    };
    opciones.allowedTools = [HERRAMIENTA_CONSULTAR];
    opciones.maxTurns = TURNOS_CONSULTA;
    opciones.canUseTool = async (herramienta, entrada) => herramienta === HERRAMIENTA_CONSULTAR
      ? { behavior: 'allow', updatedInput: entrada }
      : { behavior: 'deny', message: 'En el chat solo puedes consultar corridas.' };
  }
  const h = llamada.herramientas;
  if (h) {
    // Nada queda aprobado de antemano: cada uso pasa por el hook, que solo deja las herramientas del
    // paso dentro de su carpeta, y lo que pediría permiso se niega.
    // Las herramientas propias de Claude Code van en tools; "ejecutar" llega por un servidor MCP en
    // el mismo proceso, que manda cada comando al contenedor de la corrida.
    opciones.tools = h.permitidas.filter((p) => !p.startsWith('mcp__'));
    const ejecutar = h.ejecutar;
    const servidores: NonNullable<Options['mcpServers']> = {};
    // Servidores MCP externos del paso (Stitch para Carolina): por HTTP, con su clave en los encabezados.
    for (const [nombre, s] of Object.entries(h.mcp ?? {})) {
      if (h.permitidas.some((p) => p.startsWith(`mcp__${nombre}__`))) servidores[nombre] = { type: 'http', url: s.url, headers: s.encabezados };
    }
    if (Object.keys(servidores).length) {
      // Generar una pantalla tarda alrededor de un minuto: el tiempo de las herramientas MCP sube a 5 minutos.
      opciones.env = { ...env, MCP_TOOL_TIMEOUT: '300000' };
    }
    if (ejecutar && h.permitidas.includes(HERRAMIENTA_EJECUTAR)) {
      Object.assign(servidores, {
        fabrica: createSdkMcpServer({
          name: 'fabrica',
          tools: [tool('ejecutar', 'Ejecuta un comando de shell (sh) en el contenedor Docker de la corrida, con la copia del repositorio en /trabajo como carpeta actual: instalar dependencias, correr las pruebas, compilar, git status o git diff. Devuelve el código de salida y la salida.',
            { comando: z.string().min(1).describe('El comando, por ejemplo: npm test') },
            async ({ comando }) => ({ content: [{ type: 'text' as const, text: await ejecutar(comando) }] }))],
        }),
      });
    }
    if (Object.keys(servidores).length) opciones.mcpServers = servidores;
    opciones.maxTurns = h.maxTurnos;
    opciones.cwd = h.carpeta;
    const revisar: HookCallback = async (input) => {
      if (input.hook_event_name !== 'PreToolUse') return {};
      const motivo = rutaDeHerramienta(input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>, h.carpeta, h.permitidas);
      return motivo ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: motivo } } : {};
    };
    opciones.hooks = { PreToolUse: [{ hooks: [revisar] }] };
    opciones.canUseTool = async (herramienta, entrada) => {
      const motivo = rutaDeHerramienta(herramienta, entrada, h.carpeta, h.permitidas);
      return motivo ? { behavior: 'deny', message: motivo } : { behavior: 'allow', updatedInput: entrada };
    };
  }
  const siguiente = respaldo?.find((m) => m !== modelo);
  if (siguiente) opciones.fallbackModel = siguiente;
  return opciones;
}

/** Tokens por modelo a partir de modelUsage del resultado. */
export function consumoDe(modelUsage: Record<string, { inputTokens: number; outputTokens: number; cacheCreationInputTokens: number; cacheReadInputTokens: number }>): ConsumoModelo[] {
  return Object.entries(modelUsage).map(([modelo, u]) => ({
    modelo, entrada: u.inputTokens, salida: u.outputTokens, cacheEscritura: u.cacheCreationInputTokens, cacheLectura: u.cacheReadInputTokens,
  }));
}

/** Texto nuevo de un evento de streaming, si lo trae. */
export function fragmentoDe(m: SDKMessage): string | null {
  if (m.type !== 'stream_event' || m.parent_tool_use_id) return null;
  const e = m.event;
  return e.type === 'content_block_delta' && e.delta.type === 'text_delta' ? e.delta.text : null;
}

export function crearIaClaude({ token, secreto, carpeta }: { token: string; secreto: string; carpeta: string }): PuertoIA {
  // Una carpeta vacía de trabajo y otra de configuración, solo para la fábrica.
  const cwd = join(carpeta, 'trabajo');
  const config = join(carpeta, 'config');
  mkdirSync(cwd, { recursive: true });
  mkdirSync(config, { recursive: true });
  const env = entornoAislado(process.env, token, config);
  const huella = huellaTokenClaude(token, secreto);

  return {
    huella: () => huella,

    async responder(llamada, alFragmento): Promise<RespuestaIA> {
      let texto = '';
      let resultado: RespuestaIA | null = null;
      try {
        for await (const m of query({ prompt: llamada.mensaje, options: opcionesDe(llamada, { env, cwd, streaming: !!alFragmento }) })) {
          const fragmento = fragmentoDe(m);
          if (fragmento) { texto += fragmento; alFragmento?.(fragmento); }
          if (m.type === 'assistant' && m.error && ERRORES_DE_ACCESO.has(m.error)) {
            throw new ErrorAccesoIA(`Claude rechaza el token del plan (${m.error}).`);
          }
          if (m.type !== 'result') continue;
          if (m.subtype !== 'success' || m.is_error) {
            const detalle = m.subtype === 'success' ? m.result : m.errors.join(' · ');
            if (PARECE_DE_ACCESO.test(detalle)) throw new ErrorAccesoIA(`Claude rechaza el token del plan: ${detalle}`);
            throw new Error(`Claude no respondió: ${detalle || m.subtype}`);
          }
          resultado = { texto: m.result || texto, consumo: consumoDe(m.modelUsage) };
        }
      } catch (e) {
        if (e instanceof ErrorAccesoIA) throw e;
        const mensaje = e instanceof Error ? e.message : String(e);
        if (PARECE_DE_ACCESO.test(mensaje)) throw new ErrorAccesoIA(`Claude rechaza el token del plan: ${mensaje}`);
        throw e;
      }
      if (!resultado) throw new Error('Claude no devolvió un resultado.');
      return resultado;
    },
  };
}
