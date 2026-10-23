import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'drizzle-kit';

// La base de la fábrica (data/fabrica.db), resuelta desde este archivo: así `pnpm db:studio`
// funciona dentro de apps/server. Solo la usa Drizzle Studio; las migraciones se generan igual.
const BASE = resolve(dirname(fileURLToPath(import.meta.url)), '../../data/fabrica.db');

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/adapters/out/sqlite/esquema.ts',
  out: './src/adapters/out/sqlite/migraciones',
  dbCredentials: { url: BASE },
});
