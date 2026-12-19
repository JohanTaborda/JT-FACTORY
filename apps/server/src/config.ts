// Configuración del servidor: lee el .env (el de FABRICA_ENV_FILE en el servidor, o apps/server/.env
// en el PC), sin sobrescribir lo que ya esté en el entorno, y valida cada variable con Zod. Los
// valores nunca se imprimen. También carga de data/ los
// umbrales, los costos, los modelos por uso, los prompts, los carriles y el elenco con IA.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Alertas, AreaId, Carril, ConfigAuditoria, ConfigModelos, Costos } from '@jt/shared';
import type { PersonajeIA } from './application/ia/asistente';

const RAIZ_SERVIDOR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = resolve(RAIZ_SERVIDOR, '../../data');

/** Respaldos nocturnos por defecto: en el servidor, fuera del código; en el PC, dentro de data/ (ignorado por Git). */
const RESPALDOS_PRODUCCION = '/var/backups/fabrica';

/** Un repositorio de GitHub como dueño/nombre. */
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

const esquema = z.object({
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres (ver README).'),
  ADMIN_PASSWORD_HASH: z.string().startsWith('scrypt$', 'ADMIN_PASSWORD_HASH debe ser el hash de `pnpm crear-hash` (ejecútalo desde apps/server).'),
  GITHUB_TOKEN: z.string().default(''),
  GITHUB_WEBHOOK_SECRET: z.string().default(''),
  /** Token de escritura de los agentes (fase 11): sube la rama de la corrida, abre y fusiona su PR. */
  GITHUB_TOKEN_AGENTES: z.string().default(''),
  /** Clave de Stitch (Google) para las pantallas del diseño de Carolina; vacía, el diseño va solo en texto. */
  STITCH_API_KEY: z.string().default(''),
  /** Repositorios que se siguen (dueño/nombre, separados por coma). Sin valor, todos los que ve el token. */
  GITHUB_REPOS: z.string().default('')
    .transform((s) => s.split(',').map((r) => r.trim()).filter(Boolean))
    .pipe(z.array(z.string().regex(REPO, 'GITHUB_REPOS debe tener repositorios dueño/nombre separados por coma (por ejemplo, JohanTaborda/factory-pruebas).'))),
  CLAUDE_CODE_OAUTH_TOKEN: z.string().default(''),
  CLAUDE_TOKEN_FECHA: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'CLAUDE_TOKEN_FECHA debe tener el formato AAAA-MM-DD (la fecha en que generaste el token).').optional(),
  PORT: z.coerce.number().int().positive().default(8787),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_PATH: z.string().default(resolve(DATA, 'fabrica.db')),
  NODE_ENV: z.string().default('development'),
  /** Segundo puerto local, solo con los webhooks: es el único al que llega Tailscale Funnel. */
  PUERTO_WEBHOOKS: z.coerce.number({ error: 'PUERTO_WEBHOOKS debe ser un número de puerto.' }).int().positive().default(3001),
  /** Aviso de vida a Healthchecks.io cada 5 minutos; sin la variable no se envía nada. */
  HEALTHCHECK_URL: z.url({ protocol: /^https$/, error: 'HEALTHCHECK_URL debe ser la URL https que da Healthchecks.io.' }).optional(),
  DIR_RESPALDOS: z.string().optional(),
  /** Carpeta de las copias de trabajo de las corridas (fase 11): una por proyecto y, dentro, una por corrida. */
  CORRIDAS_DIR: z.string().refine(isAbsolute, 'CORRIDAS_DIR debe ser una ruta absoluta (por ejemplo, C:\Users\Johan\fabrica-corridas).').optional(),
  /** Puerto del PC (solo 127.0.0.1) donde se ve la vista previa de la pantalla de Proyectos. */
  VISTA_PREVIA_PUERTO: z.coerce.number({ error: 'VISTA_PREVIA_PUERTO debe ser un número de puerto.' }).int().min(1024).max(65535).default(5180),
  /** Contacto que piden Apple y Google al enviar avisos al celular (mailto: o https:). */
  AVISOS_CONTACTO: z.string().regex(/^(mailto:|https:\/\/)\S+$/, 'AVISOS_CONTACTO debe empezar por mailto: o https://.').default('mailto:avisos@example.com'),
  /** Carpeta de Claude Code de la fábrica en el servidor (la define el servicio de systemd). */
  CLAUDE_CONFIG_DIR: z.string().optional(),
}).refine((c) => c.PUERTO_WEBHOOKS !== c.PORT, { path: ['PUERTO_WEBHOOKS'], message: 'PUERTO_WEBHOOKS debe ser distinto de PORT.' })
  .refine((c) => c.VISTA_PREVIA_PUERTO !== c.PORT && c.VISTA_PREVIA_PUERTO !== c.PUERTO_WEBHOOKS, { path: ['VISTA_PREVIA_PUERTO'], message: 'VISTA_PREVIA_PUERTO debe ser distinto de PORT y de PUERTO_WEBHOOKS.' })
  .transform((c) => ({ ...c, DIR_RESPALDOS: c.DIR_RESPALDOS ?? (c.NODE_ENV === 'production' ? RESPALDOS_PRODUCCION : resolve(DATA, 'respaldos')) }));

export type Entorno = z.infer<typeof esquema>;

/** El .env que se carga: el de FABRICA_ENV_FILE (en el servidor, fuera del clon) o el de apps/server. */
export const archivoEnv = (env: NodeJS.ProcessEnv) => env.FABRICA_ENV_FILE || resolve(RAIZ_SERVIDOR, '.env');

/** Valida las variables (las vacías cuentan como no definidas). El error nombra cada variable, nunca su valor. */
export function validarEntorno(valores: NodeJS.ProcessEnv, origen = 'el .env'): Entorno {
  const r = esquema.safeParse(Object.fromEntries(Object.entries(valores).filter(([, v]) => v !== '')));
  if (r.success) return r.data;
  const faltan = r.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Configuración incompleta en ${origen}:\n${faltan}`);
}

/**
 * Carpeta propia de Claude Code para la fábrica. En el servidor es CLAUDE_CONFIG_DIR, la única
 * escribible para Claude con el servicio endurecido; en el PC siempre data/claude, para no usar la de Johan.
 */
/**
 * Dónde está la web compilada que sirve Fastify: en producción, o en el PC con `pnpm oficina`
 * (--servir-web) para abrirla también desde el celular por Tailscale, sin pasar a modo producción.
 * En desarrollo normal la sirve Vite.
 */
export const carpetaWebDe = (nodeEnv: string, argv: readonly string[]) =>
  nodeEnv === 'production' || argv.includes('--servir-web') ? resolve(RAIZ_SERVIDOR, '../web/dist') : undefined;

export const carpetaClaudeDe = (e: Entorno) =>
  (e.NODE_ENV === 'production' && e.CLAUDE_CONFIG_DIR) || resolve(DATA, 'claude');

export type Config = Entorno & {
  alertas: Alertas;
  costos: Costos;
  /** La revisión semanal de Martín (data/auditoria.json). */
  auditoria: ConfigAuditoria;
  modelos: ConfigModelos;
  /** Prompt base de conversación (data/prompts/base-conversacion.txt). */
  promptBase: string;
  /** Prompt base de trabajo de los carriles (data/prompts/base-trabajo.txt). */
  promptTrabajo: string;
  /** Instrucciones del paso del brief de Juan (data/prompts/pasos/brief.txt). */
  instruccionesBrief: string;
  /** Instrucciones de los demás pasos (data/prompts/pasos/<nombre>.txt), por nombre (spec, impl-prueba…). */
  instruccionesPasos: Record<string, string>;
  /** Los carriles con sus pasos (data/carriles.json). */
  carriles: Carril[];
  /** Carpeta vacía donde trabaja un paso sin repositorio (data/trabajo). */
  carpetaSinRepo: string;
  /** Archivos de las corridas que no van al repositorio (las imágenes del diseño): data/corridas. */
  carpetaCorridas: string;
  /** Juan, los coordinadores y los especialistas, con su perfil (data/prompts/perfiles/). */
  personajesIA: Record<string, PersonajeIA>;
  /** Coordinador de cada área (data/areas.json); Gerencia no tiene, así que va Juan. */
  coordinadores: Partial<Record<AreaId, string>>;
  /** ANTHROPIC_API_KEY está en el entorno: tendría prioridad sobre el token, así que la IA no se usa. */
  apiKeyAnthropic: boolean;
  /** Carpeta propia de Claude Code para la fábrica (sesiones y configuración aisladas). */
  carpetaClaude: string;
  /** Versión de la fábrica (package.json), para /salud. */
  version: string;
  /** La web compilada (apps/web/dist): la sirve Fastify en producción o con --servir-web; si no, Vite. */
  carpetaWeb?: string;
};

interface PersonajeJson { id: string; nombre: string; rol: string; areaId: AreaId; perfil?: string }
interface AreaJson { id: AreaId; coordinadorId: string | null }

export function cargarConfig(): Config {
  const env = archivoEnv(process.env);
  if (existsSync(env)) process.loadEnvFile(env);
  else if (process.env.FABRICA_ENV_FILE) throw new Error(`No existe el .env de FABRICA_ENV_FILE (${env}).`);
  const entorno = validarEntorno(process.env, process.env.FABRICA_ENV_FILE ? env : 'apps/server/.env');
  const texto = (archivo: string) => readFileSync(resolve(DATA, archivo), 'utf8');
  const json = <T>(archivo: string) => JSON.parse(texto(archivo)) as T;

  // Los personajes con perfil conversan con IA; su perfil vive en un archivo de texto propio.
  const personajesIA: Record<string, PersonajeIA> = {};
  for (const p of json<PersonajeJson[]>('personajes.json')) {
    if (!p.perfil) continue;
    personajesIA[p.id] = { id: p.id, nombre: p.nombre, cargo: p.rol, areaId: p.areaId, perfil: texto(`prompts/perfiles/${p.id}.txt`) };
  }
  const coordinadores: Partial<Record<AreaId, string>> = { gerencia: 'juan' };
  for (const a of json<AreaJson[]>('areas.json')) if (a.coordinadorId) coordinadores[a.id] = a.coordinadorId;

  return {
    ...entorno,
    alertas: json<Alertas>('alertas.json'),
    costos: json<Costos>('costos.json'),
    auditoria: json<ConfigAuditoria>('auditoria.json'),
    modelos: json<ConfigModelos>('modelos.json'),
    promptBase: texto('prompts/base-conversacion.txt'),
    promptTrabajo: texto('prompts/base-trabajo.txt'),
    instruccionesBrief: texto('prompts/pasos/brief.txt'),
    instruccionesPasos: Object.fromEntries(readdirSync(resolve(DATA, 'prompts/pasos')).filter((n) => n.endsWith('.txt'))
      .map((n) => [n.replace(/.txt$/, ''), texto(`prompts/pasos/${n}`)])),
    carriles: json<Carril[]>('carriles.json'),
    carpetaSinRepo: resolve(DATA, 'trabajo'),
    carpetaCorridas: resolve(DATA, 'corridas'),
    personajesIA,
    coordinadores,
    apiKeyAnthropic: !!process.env.ANTHROPIC_API_KEY,
    carpetaClaude: carpetaClaudeDe(entorno),
    version: (JSON.parse(readFileSync(resolve(RAIZ_SERVIDOR, 'package.json'), 'utf8')) as { version: string }).version,
    carpetaWeb: carpetaWebDe(entorno.NODE_ENV, process.argv),
  };
}
