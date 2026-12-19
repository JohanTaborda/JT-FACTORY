// Esquema de SQLite (Drizzle). Cada entidad se guarda completa en JSON, con las columnas que
// sirven para buscar u ordenar aparte. Las migraciones se generan con `pnpm --filter server db:generar`.
import type { Corrida, Decision, Hallazgo, IssueSentry, Junta, LineaActividad, Memoria, Peticion, PullRequest } from '@jt/shared';
import type { ConversacionGuardada } from '../../../ports/almacen';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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

/** Conversaciones con los personajes: abiertas mientras Johan habla; al cerrarlas quedan como memoria. */
export const conversaciones = sqliteTable('conversaciones', {
  id: text('id').primaryKey(),
  personajeId: text('personaje_id').notNull(),
  estado: text('estado').notNull(),
  actualizada: text('actualizada').notNull(),
  datos: text('datos', { mode: 'json' }).$type<ConversacionGuardada>().notNull(),
}, (t) => [index('conversaciones_personaje').on(t.personajeId, t.estado)]);

/** Memoria de los personajes: resúmenes, hechos, decisiones y opiniones. */
export const memorias = sqliteTable('memorias', {
  id: text('id').primaryKey(),
  personajeId: text('personaje_id').notNull(),
  importancia: integer('importancia').notNull(),
  fecha: text('fecha').notNull(),
  datos: text('datos', { mode: 'json' }).$type<Memoria>().notNull(),
}, (t) => [index('memorias_personaje').on(t.personajeId)]);

export const juntas = sqliteTable('juntas', {
  id: text('id').primaryKey(),
  estado: text('estado').notNull(),
  inicio: text('inicio').notNull(),
  datos: text('datos', { mode: 'json' }).$type<Junta>().notNull(),
});

/** Cada llamada a Claude con los tokens que reportó el SDK, por modelo (Uso del plan). */
export const consumo = sqliteTable('consumo', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  fecha: text('fecha').notNull(),
  uso: text('uso').notNull(),
  personajeId: text('personaje_id'),
  modelo: text('modelo').notNull(),
  entrada: integer('entrada').notNull(),
  salida: integer('salida').notNull(),
  cacheEscritura: integer('cache_escritura').notNull(),
  cacheLectura: integer('cache_lectura').notNull(),
}, (t) => [index('consumo_fecha').on(t.fecha)]);

/** Peticiones a la oficina ("Pedirle algo"), con el brief de Juan dentro. */
export const peticiones = sqliteTable('peticiones', {
  id: text('id').primaryKey(),
  fecha: text('fecha').notNull(),
  datos: text('datos', { mode: 'json' }).$type<Peticion>().notNull(),
}, (t) => [index('peticiones_fecha').on(t.fecha)]);

/** Corridas de los carriles: su paso, su estado y su copia del repositorio. */
export const corridas = sqliteTable('corridas', {
  id: text('id').primaryKey(),
  estado: text('estado').notNull(),
  inicio: text('inicio').notNull(),
  datos: text('datos', { mode: 'json' }).$type<Corrida>().notNull(),
}, (t) => [index('corridas_estado').on(t.estado)]);

/** Hallazgos de Auditoría (revisión de Martín y errores de Sentry). */
export const hallazgos = sqliteTable('hallazgos', {
  id: text('id').primaryKey(),
  estado: text('estado').notNull(),
  fecha: text('fecha').notNull(),
  datos: text('datos', { mode: 'json' }).$type<Hallazgo>().notNull(),
}, (t) => [index('hallazgos_estado').on(t.estado)]);

/** Issues de Sentry que la fábrica conoce, con sus usuarios afectados en 24 horas. */
export const issues = sqliteTable('issues', {
  id: text('id').primaryKey(),
  estado: text('estado').notNull(),
  visto: text('visto').notNull(),
  datos: text('datos', { mode: 'json' }).$type<IssueSentry>().notNull(),
});

/** Ajustes del servidor por clave (por ejemplo, la última verificación del token de Claude). */
export const ajustes = sqliteTable('ajustes', {
  clave: text('clave').primaryKey(),
  valor: text('valor', { mode: 'json' }).notNull(),
});
