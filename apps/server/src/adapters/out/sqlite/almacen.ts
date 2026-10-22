// Adaptador de salida: el almacén de la fábrica en SQLite con Drizzle. Al abrir aplica las
// migraciones pendientes; cada `guardar` va en una sola transacción.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { asc, desc, ne, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { Almacen, CambiosAlmacen } from '../../../ports/almacen';
import * as t from './esquema';

const MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), 'migraciones');

export function crearAlmacenSqlite(ruta: string): Almacen & { cerrar(): void } {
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
      });
    },

    cerrar: () => sqlite.close(),
  };
}
