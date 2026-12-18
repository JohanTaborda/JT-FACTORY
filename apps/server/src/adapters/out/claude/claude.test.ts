import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { consumoDe, entornoAislado, fragmentoDe, huellaTokenClaude, opcionesDe, rutaDeHerramienta, HERRAMIENTA_EJECUTAR } from './claude';
import { HERRAMIENTA_CONSULTAR } from '../../../ports/modelo-ia';

const llamada = {
  uso: 'conversacion' as const, personajeId: 'mariana', sistema: 'Eres Mariana.', mensaje: 'Hola',
  modelo: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' as const, respaldo: ['claude-haiku-5-5'] },
};

describe('Claude con el Agent SDK: un chat aislado', () => {
  it('sin herramientas, un turno, el prompt de sistema propio y sin leer configuración del disco ni guardar la sesión', () => {
    const o = opcionesDe(llamada, { env: { X: '1' }, cwd: '/vacia', streaming: true });
    expect(o).toMatchObject({
      systemPrompt: 'Eres Mariana.', model: 'claude-sonnet-5-5', effort: 'medium', fallbackModel: 'claude-haiku-5-5',
      tools: [], maxTurns: 1, settingSources: [], persistSession: false, includePartialMessages: true, cwd: '/vacia', env: { X: '1' },
    });
  });

  it('con consultarCorrida, el chat solo tiene la herramienta de consulta (de solo lectura), en pocos turnos', async () => {
    const o = opcionesDe({ ...llamada, consultarCorrida: async () => 'detalle' }, { env: {}, cwd: '/vacia', streaming: false });
    expect(o.tools).toEqual([]);
    expect(o.maxTurns).toBe(4);
    expect(o.allowedTools).toEqual([HERRAMIENTA_CONSULTAR]);
    expect(Object.keys(o.mcpServers ?? {})).toEqual(['fabrica']);
    expect(await o.canUseTool!(HERRAMIENTA_CONSULTAR, { corrida: 'c-6', parte: 'spec' }, {} as never)).toMatchObject({ behavior: 'allow' });
    expect(await o.canUseTool!('Bash', { command: 'ls' }, {} as never)).toMatchObject({ behavior: 'deny' });
  });

  it('sin respaldo no pasa fallbackModel (y nunca el mismo modelo)', () => {
    expect(opcionesDe({ ...llamada, modelo: { modelo: 'claude-haiku-5-5', esfuerzo: 'low' } }, { env: {}, cwd: '/', streaming: false }).fallbackModel).toBeUndefined();
    expect(opcionesDe({ ...llamada, modelo: { modelo: 'claude-haiku-5-5', esfuerzo: 'low', respaldo: ['claude-haiku-5-5'] } }, { env: {}, cwd: '/', streaming: false }).fallbackModel).toBeUndefined();
  });

  it('el entorno del proceso no lleva ANTHROPIC_API_KEY ni ajustes de Claude de Johan: solo el token del plan y una carpeta propia', () => {
    const env = entornoAislado({ PATH: '/bin', ANTHROPIC_API_KEY: 'sk-ant', ANTHROPIC_BASE_URL: 'x', CLAUDE_CONFIG_DIR: '/home/johan/.claude', CLAUDE_CODE_USE_BEDROCK: '1' }, 'oauth', '/fabrica/claude');
    expect(env).toEqual({
      PATH: '/bin', CLAUDE_CODE_OAUTH_TOKEN: 'oauth', CLAUDE_CONFIG_DIR: '/fabrica/claude',
      // Sin la llamada en segundo plano al modelo rápido (título de la sesión) ni tráfico no esencial.
      CLAUDE_CODE_DISABLE_TERMINAL_TITLE: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    });
  });

  it('lee el texto nuevo de los eventos de streaming (y no los de herramientas)', () => {
    const delta = { type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hola' } } } as unknown as SDKMessage;
    expect(fragmentoDe(delta)).toBe('Hola');
    expect(fragmentoDe({ ...delta, parent_tool_use_id: 'x' } as SDKMessage)).toBeNull();
    expect(fragmentoDe({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start' } } as unknown as SDKMessage)).toBeNull();
  });

  it('el consumo sale de modelUsage, por modelo', () => {
    expect(consumoDe({
      'claude-sonnet-5-5': { inputTokens: 900, outputTokens: 300, cacheCreationInputTokens: 50, cacheReadInputTokens: 4000 },
      'claude-haiku-5-5': { inputTokens: 10, outputTokens: 5, cacheCreationInputTokens: 0, cacheReadInputTokens: 0 },
    })).toEqual([
      { modelo: 'claude-sonnet-5-5', entrada: 900, salida: 300, cacheEscritura: 50, cacheLectura: 4000 },
      { modelo: 'claude-haiku-5-5', entrada: 10, salida: 5, cacheEscritura: 0, cacheLectura: 0 },
    ]);
  });

  it('un paso de carril: solo sus herramientas, en su carpeta y con su límite de turnos', () => {
    const o = opcionesDe({ ...llamada, herramientas: { permitidas: ['Read', 'Grep', 'Glob'], carpeta: 'C:/corridas/tienda/corrida-3', maxTurnos: 30 } },
      { env: {}, cwd: '/vacia', streaming: false });
    expect(o).toMatchObject({ tools: ['Read', 'Grep', 'Glob'], maxTurns: 30, cwd: 'C:/corridas/tienda/corrida-3', settingSources: [], persistSession: false });
    expect(o.allowedTools).toBeUndefined();
    expect(o.hooks?.PreToolUse).toHaveLength(1);
    expect(o.canUseTool).toBeTypeOf('function');
  });

  it('el paso no puede leer fuera de su carpeta', () => {
    // Rutas absolutas del sistema donde corren las pruebas (C:\… en Windows, /… en Linux).
    const c = resolve('/corridas/tienda/corrida-3');
    expect(rutaDeHerramienta('Read', { file_path: join(c, 'src', 'app.ts') }, c)).toBeNull();
    expect(rutaDeHerramienta('Read', { file_path: 'src/app.ts' }, c)).toBeNull();
    expect(rutaDeHerramienta('Grep', { pattern: 'pagar' }, c)).toBeNull();
    expect(rutaDeHerramienta('Glob', { pattern: '**/*.ts', path: join(c, 'src') }, c)).toBeNull();
    expect(rutaDeHerramienta('Read', { file_path: resolve('/Users/Johan/proyecto/apps/server/.env') }, c)).toMatch(/fuera de la carpeta/);
    expect(rutaDeHerramienta('Read', { file_path: '../../otra/.env' }, c)).toMatch(/fuera de la carpeta/);
    expect(rutaDeHerramienta('Grep', { pattern: 'x', path: resolve('/corridas/tienda/corrida-30') }, c)).toMatch(/fuera de la carpeta/);
    expect(rutaDeHerramienta('Glob', { pattern: `${resolve('/Users')}/**/*.env` }, c)).toMatch(/fuera de la carpeta/);
    expect(rutaDeHerramienta('Bash', { command: 'ls' }, c)).toMatch(/no está permitida/);
  });

  it('un paso con comandos tiene "ejecutar" (Docker) en lugar de Bash', () => {
    const permitidas = ['Read', 'Write', HERRAMIENTA_EJECUTAR];
    const o = opcionesDe({ ...llamada, herramientas: { permitidas, carpeta: resolve('/corridas/c-3'), maxTurnos: 40, ejecutar: async () => 'ok' } },
      { env: {}, cwd: 'x', streaming: false });
    expect(o.tools).toEqual(['Read', 'Write']);
    expect(Object.keys(o.mcpServers ?? {})).toEqual(['fabrica']);
    expect(rutaDeHerramienta(HERRAMIENTA_EJECUTAR, { comando: 'npm test' }, resolve('/corridas/c-3'), permitidas)).toBeNull();
    expect(rutaDeHerramienta('Bash', { command: 'npm test' }, resolve('/corridas/c-3'), permitidas)).toMatch(/no está permitida/);
    // Sin la función, no hay servidor de comandos aunque el paso la nombre.
    expect(opcionesDe({ ...llamada, herramientas: { permitidas, carpeta: 'c', maxTurnos: 1 } }, { env: {}, cwd: 'x', streaming: false }).mcpServers).toBeUndefined();
  });

  it('Carolina tiene Stitch por HTTP con su clave, solo con las herramientas permitidas y más tiempo por herramienta', () => {
    const permitidas = ['Read', 'mcp__stitch__generate_screen_from_text', 'mcp__stitch__get_screen'];
    const mcp = { stitch: { url: 'https://stitch.ejemplo/mcp', encabezados: { 'X-Goog-Api-Key': 'clave' } } };
    const o = opcionesDe({ ...llamada, herramientas: { permitidas, carpeta: resolve('/corridas/c-3'), maxTurnos: 40, mcp } }, { env: { X: '1' }, cwd: '/vacia', streaming: false });
    expect(o.mcpServers).toEqual({ stitch: { type: 'http', url: 'https://stitch.ejemplo/mcp', headers: { 'X-Goog-Api-Key': 'clave' } } });
    expect(o.tools).toEqual(['Read']);
    expect(o.env).toMatchObject({ X: '1', MCP_TOOL_TIMEOUT: '300000' });
    expect(rutaDeHerramienta('mcp__stitch__get_screen', { name: 'projects/1/screens/2' }, resolve('/corridas/c-3'), permitidas)).toBeNull();
    expect(rutaDeHerramienta('mcp__stitch__delete_project', { name: 'projects/1' }, resolve('/corridas/c-3'), permitidas)).toMatch(/no está permitida/);
    // Sin ninguna herramienta de Stitch permitida, el servidor no se conecta.
    expect(opcionesDe({ ...llamada, herramientas: { permitidas: ['Read'], carpeta: 'c', maxTurnos: 1, mcp } }, { env: {}, cwd: 'x', streaming: false }).mcpServers).toBeUndefined();
  });

  it('la huella identifica el token sin mostrarlo', () => {
    const h = huellaTokenClaude('sk-ant-oat01-123', 'secreto');
    expect(h).toMatch(/^[0-9a-f]{12}$/);
    expect(huellaTokenClaude('sk-ant-oat01-456', 'secreto')).not.toBe(h);
  });
});
