// Esquema de SQLite (Drizzle). Cada entidad se guarda completa en JSON, con las columnas que
// sirven para buscar u ordenar aparte. Las migraciones se generan con `pnpm --filter server db:generar`.
import type { Decision, LineaActividad, PullRequest } from '@jt/shared';
import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const prs = sqliteTable('prs', {
  repo: text('repo').notNull(),
  numero: integer('numero').notNull(),
  datos: text('datos', { mode: 'json' }).$type<PullRequest>().notNull(),
}, (t) => [primaryKey({ columns: [t.repo, t.numero] })]);

export const decisiones = sqliteTable('decisiones', {
  id: text('id').primaryKey(),
  estado: text('estado').notNull(),
  creada: text('creada').notNull(),
  /** Cuándo salió de la bandeja (resuelta, archivada o cerrada): ordena el historial. */
  resueltaEn: text('resuelta_en'),
  datos: text('datos', { mode: 'json' }).$type<Decision>().notNull(),
});

export const actividad = sqliteTable('actividad', {
  orden: integer('orden').primaryKey({ autoIncrement: true }),
  id: text('id').notNull().unique(),
  fecha: text('fecha').notNull(),
  datos: text('datos', { mode: 'json' }).$type<LineaActividad>().notNull(),
});

/** Todo lo que pasa, en orden: historial, depuración y reconstrucción del estado. */
export const eventos = sqliteTable('eventos', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  tipo: text('tipo').notNull(),
  fecha: text('fecha').notNull(),
  payload: text('payload', { mode: 'json' }).notNull(),
});
