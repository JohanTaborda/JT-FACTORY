import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/adapters/out/sqlite/esquema.ts',
  out: './src/adapters/out/sqlite/migraciones',
});
