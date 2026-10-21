// Configuración del servidor: lee apps/server/.env (sin sobrescribir lo que ya esté en el entorno)
// y valida cada variable con Zod. Los valores nunca se imprimen.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { Alertas, Costos } from '@jt/shared';

const RAIZ_SERVIDOR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = resolve(RAIZ_SERVIDOR, '../../data');

const esquema = z.object({
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres (ver README).'),
  ADMIN_PASSWORD_HASH: z.string().startsWith('scrypt$', 'ADMIN_PASSWORD_HASH debe ser el hash de `pnpm crear-hash` (ejecútalo desde apps/server).'),
  GITHUB_TOKEN: z.string().default(''),
  GITHUB_WEBHOOK_SECRET: z.string().default(''),
  PORT: z.coerce.number().int().positive().default(8787),
  HOST: z.string().default('127.0.0.1'),
  DATABASE_PATH: z.string().default(resolve(DATA, 'fabrica.db')),
  NODE_ENV: z.string().default('development'),
});

export type Config = z.infer<typeof esquema> & { alertas: Alertas; costos: Costos };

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
  const json = <T>(archivo: string) => JSON.parse(readFileSync(resolve(DATA, archivo), 'utf8')) as T;
  return { ...r.data, alertas: json<Alertas>('alertas.json'), costos: json<Costos>('costos.json') };
}
