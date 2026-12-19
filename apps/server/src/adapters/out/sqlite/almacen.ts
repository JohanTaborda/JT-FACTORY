// Adaptador de salida: el almacén de la fábrica en SQLite con Drizzle. Al abrir aplica las
// migraciones pendientes; cada `guardar` va en una sola transacción. También responde a /salud y
// hace la copia nocturna con la API de respaldo de SQLite (consistente aunque la base esté en uso).
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { and, asc, desc, eq, gte, inArray, ne, notInArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { RegistroConsumo } from '../../../domain/ia/consumo';
import type { Almacen, CambiosAlmacen } from '../../../ports/almacen';
import * as t from './esquema';

const MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), 'migraciones');

export interface AlmacenSqlite extends Almacen {
  /** Copia consistente de la base en `destino`, sin detener el servidor. */
  respaldar(destino: string): Promise<void>;
  cerrar(): void;
}

export function crearAlmacenSqlite(ruta: string): AlmacenSqlite {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true });
  const sqlite = new Database(ruta);
  sqlite.pragma('journal_mode = WAL');
  const db = drizzle(sqlite, { schema: t });
  migrate(db, { migrationsFolder: MIGRACIONES });

  return {
    leerPrs: () => db.select({ datos: t.prs.datos }).from(t.prs).orderBy(asc(t.prs.repo), asc(t.prs.numero)).all().map((r) => r.datos),
    leerDecisiones: () => db.select({ datos: t.decisiones.datos }).from(t.decisiones).orderBy(asc(t.decisiones.creada)).all().map((r) => r.datos),
    leerActividad: (limite) => db.select({ datos: t.actividad.datos }).from(t.actividad).orderBy(desc(t.actividad.orden)).limit(limite).all().map((r) => r.datos),
    leerHistorial: (limite) => db.select({ datos: t.decisiones.datos }).from(t.decisiones).where(ne(t.decisiones.estado, 'pendiente'))
      .orderBy(desc(t.decisiones.resueltaEn)).limit(limite).all().map((r) => r.datos),
    leerConversacion: (personajeId) => db.select({ datos: t.conversaciones.datos }).from(t.conversaciones)
      .where(and(eq(t.conversaciones.personajeId, personajeId), eq(t.conversaciones.estado, 'abierta')))
      .orderBy(desc(t.conversaciones.actualizada)).limit(1).all()[0]?.datos ?? null,
    leerConversacionesAbiertas: () => db.select({ datos: t.conversaciones.datos }).from(t.conversaciones)
      .where(eq(t.conversaciones.estado, 'abierta')).all().map((r) => r.datos),
    leerConversacionPorId: (id) => db.select({ datos: t.conversaciones.datos }).from(t.conversaciones).where(eq(t.conversaciones.id, id)).all()[0]?.datos ?? null,
    leerMemorias: (personajeId) => db.select({ datos: t.memorias.datos }).from(t.memorias)
      .where(eq(t.memorias.personajeId, personajeId)).orderBy(desc(t.memorias.importancia), desc(t.memorias.fecha)).all().map((r) => r.datos),
    leerJunta: (id) => db.select({ datos: t.juntas.datos }).from(t.juntas).where(eq(t.juntas.id, id)).all()[0]?.datos ?? null,
    leerJuntaActiva: () => db.select({ datos: t.juntas.datos }).from(t.juntas)
      .where(ne(t.juntas.estado, 'terminada')).orderBy(desc(t.juntas.inicio)).limit(1).all()[0]?.datos ?? null,
    leerJuntas: (limite) => db.select({ datos: t.juntas.datos }).from(t.juntas)
      .where(eq(t.juntas.estado, 'terminada')).orderBy(desc(t.juntas.inicio)).limit(limite).all().map((r) => r.datos),
    leerConsumo: (desde) => db.select().from(t.consumo).where(gte(t.consumo.fecha, desde)).orderBy(asc(t.consumo.id)).all()
      .map(({ fecha, uso, personajeId, modelo, entrada, salida, cacheEscritura, cacheLectura }): RegistroConsumo => ({
        fecha, uso: uso as RegistroConsumo['uso'], ...(personajeId ? { personajeId } : {}), modelo, entrada, salida, cacheEscritura, cacheLectura,
      })),
    leerPeticiones: (limite) => db.select({ datos: t.peticiones.datos }).from(t.peticiones).orderBy(desc(t.peticiones.fecha)).limit(limite).all().map((r) => r.datos),
    leerPeticion: (id) => db.select({ datos: t.peticiones.datos }).from(t.peticiones).where(eq(t.peticiones.id, id)).all()[0]?.datos ?? null,
    leerHallazgos: () => db.select({ datos: t.hallazgos.datos }).from(t.hallazgos).orderBy(desc(t.hallazgos.fecha)).all().map((r) => r.datos),
    leerIssues: () => db.select({ datos: t.issues.datos }).from(t.issues).orderBy(desc(t.issues.visto)).all().map((r) => r.datos),
    leerCorridas: (limiteCerradas) => [
      ...db.select({ datos: t.corridas.datos }).from(t.corridas).where(inArray(t.corridas.estado, ['en_cola', 'en_curso', 'esperando_aprobacion']))
        .orderBy(asc(t.corridas.inicio)).all().map((r) => r.datos),
      ...db.select({ datos: t.corridas.datos }).from(t.corridas).where(notInArray(t.corridas.estado, ['en_cola', 'en_curso', 'esperando_aprobacion']))
        .orderBy(desc(t.corridas.inicio)).limit(limiteCerradas).all().map((r) => r.datos),
    ],
    leerAjuste: <T>(clave: string) => (db.select({ valor: t.ajustes.valor }).from(t.ajustes).where(eq(t.ajustes.clave, clave)).all()[0]?.valor as T | undefined) ?? null,

    guardar: (c: CambiosAlmacen) => {
      db.transaction((tx) => {
        for (const pr of c.prs ?? []) {
          tx.insert(t.prs).values({ repo: pr.repo, numero: pr.numero, datos: pr })
            .onConflictDoUpdate({ target: [t.prs.repo, t.prs.numero], set: { datos: sql`excluded.datos` } }).run();
        }
        for (const d of c.decisiones ?? []) {
          const fila = { estado: d.estado, creada: d.creada, resueltaEn: d.resueltaEn ?? null, datos: d };
          tx.insert(t.decisiones).values({ id: d.id, ...fila })
            .onConflictDoUpdate({ target: t.decisiones.id, set: fila }).run();
        }
        for (const a of c.actividad ?? []) tx.insert(t.actividad).values({ id: a.id, fecha: a.fecha, datos: a }).run();
        for (const e of c.eventos ?? []) tx.insert(t.eventos).values({ tipo: e.tipo, fecha: e.fecha, payload: e.payload }).run();
        for (const x of c.conversaciones ?? []) {
          const fila = { personajeId: x.coordinadorId, estado: x.estado, actualizada: x.actualizada, datos: x };
          tx.insert(t.conversaciones).values({ id: x.id, ...fila }).onConflictDoUpdate({ target: t.conversaciones.id, set: fila }).run();
        }
        for (const m of c.memorias ?? []) {
          const fila = { personajeId: m.coordinadorId, importancia: m.importancia, fecha: m.fecha, datos: m };
          tx.insert(t.memorias).values({ id: m.id, ...fila }).onConflictDoUpdate({ target: t.memorias.id, set: fila }).run();
        }
        for (const j of c.juntas ?? []) {
          const fila = { estado: j.estado, inicio: j.inicio, datos: j };
          tx.insert(t.juntas).values({ id: j.id, ...fila }).onConflictDoUpdate({ target: t.juntas.id, set: fila }).run();
        }
        for (const r of c.consumo ?? []) tx.insert(t.consumo).values({ ...r, personajeId: r.personajeId ?? null }).run();
        for (const p of c.peticiones ?? []) {
          tx.insert(t.peticiones).values({ id: p.id, fecha: p.fecha, datos: p })
            .onConflictDoUpdate({ target: t.peticiones.id, set: { fecha: p.fecha, datos: p } }).run();
        }
        for (const x of c.corridas ?? []) {
          const fila = { estado: x.estado, inicio: x.inicio, datos: x };
          tx.insert(t.corridas).values({ id: x.id, ...fila }).onConflictDoUpdate({ target: t.corridas.id, set: fila }).run();
        }
        for (const h of c.hallazgos ?? []) {
          const fila = { estado: h.estado, fecha: h.fecha, datos: h };
          tx.insert(t.hallazgos).values({ id: h.id, ...fila }).onConflictDoUpdate({ target: t.hallazgos.id, set: fila }).run();
        }
        for (const i of c.issues ?? []) {
          const fila = { estado: i.estado, visto: i.visto, datos: i };
          tx.insert(t.issues).values({ id: i.id, ...fila }).onConflictDoUpdate({ target: t.issues.id, set: fila }).run();
        }
        if (c.borrar?.juntas?.length) tx.delete(t.juntas).where(inArray(t.juntas.id, c.borrar.juntas)).run();
        if (c.borrar?.memorias?.length) tx.delete(t.memorias).where(inArray(t.memorias.id, c.borrar.memorias)).run();
        for (const p of c.borrar?.prs ?? []) tx.delete(t.prs).where(and(eq(t.prs.repo, p.repo), eq(t.prs.numero, p.numero))).run();
        for (const [clave, valor] of Object.entries(c.ajustes ?? {})) {
          tx.insert(t.ajustes).values({ clave, valor }).onConflictDoUpdate({ target: t.ajustes.clave, set: { valor } }).run();
        }
      });
    },

    comprobar: () => { sqlite.prepare('SELECT 1').get(); },
    respaldar: async (destino) => { await sqlite.backup(destino); },
    cerrar: () => { sqlite.close(); },
  };
}
