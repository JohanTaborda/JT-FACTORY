// Configuración del servidor: lee apps/server/.env (sin sobrescribir lo que ya esté en el entorno)
// y valida cada variable con Zod. Los valores nunca se imprimen. También carga de data/ los
// umbrales, los costos, los modelos por uso, los prompts y el elenco con IA.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Alertas, AreaId, ConfigModelos, Costos } from '@jt/shared';
import type { PersonajeIA } from './application/ia/asistente';

const RAIZ_SERVIDOR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = resolve(RAIZ_SERVIDOR, '../../data');

const esquema = z.object({
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres (ver README).'),
  ADMIN_PASSWORD_HASH: z.string().startsWith('scrypt$', 'ADMIN_PASSWORD_HASH debe ser el hash de `pnpm crear-hash` (ejecútalo desde apps/server).'),
  GITHUB_TOKEN: z.string().default(''),
  GITHUB_WEBHOOK_SECRET: z.string().default(''),
  CLAUDE_CODE_OAUTH_TOKEN: z.string().default(''),
  CLAUDE_TOKEN_FECHA: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'CLAUDE_TOKEN_FECHA debe tener el formato AAAA-MM-DD (la fecha en que generaste el token).').optional(),
  PORT: z.coerce.number().int().positive().default(8787),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_PATH: z.string().default(resolve(DATA, 'fabrica.db')),
  NODE_ENV: z.string().default('development'),
});

export type Config = z.infer<typeof esquema> & {
  alertas: Alertas;
  costos: Costos;
  modelos: ConfigModelos;
  /** Prompt base de conversación (data/prompts/base-conversacion.txt). */
  promptBase: string;
  /** Juan, los coordinadores y los especialistas, con su perfil (data/prompts/perfiles/). */
  personajesIA: Record<string, PersonajeIA>;
  /** Coordinador de cada área (data/areas.json); Gerencia no tiene, así que va Juan. */
  coordinadores: Partial<Record<AreaId, string>>;
  /** ANTHROPIC_API_KEY está en el entorno: tendría prioridad sobre el token, así que la IA no se usa. */
  apiKeyAnthropic: boolean;
  /** Carpeta propia de Claude Code para la fábrica (sesiones y configuración aisladas). */
  carpetaClaude: string;
};

interface PersonajeJson { id: string; nombre: string; rol: string; areaId: AreaId; perfil?: string }
interface AreaJson { id: AreaId; coordinadorId: string | null }

export function cargarConfig(): Config {
  const env = resolve(RAIZ_SERVIDOR, '.env');
  if (existsSync(env)) process.loadEnvFile(env);
  // Variables vacías en el .env cuentan como no definidas.
  const valores = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
  const r = esquema.safeParse(valores);
  if (!r.success) {
    const faltan = r.error.issues.map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Configuración incompleta en apps/server/.env:\n${faltan}`);
  }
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
    ...r.data,
    alertas: json<Alertas>('alertas.json'),
    costos: json<Costos>('costos.json'),
    modelos: json<ConfigModelos>('modelos.json'),
    promptBase: texto('prompts/base-conversacion.txt'),
    personajesIA,
    coordinadores,
    apiKeyAnthropic: !!process.env.ANTHROPIC_API_KEY,
    carpetaClaude: resolve(DATA, 'claude'),
  };
}
