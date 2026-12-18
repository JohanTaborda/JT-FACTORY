import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, describe, expect, it } from 'vitest';
import type { Hallazgo, IssueSentry } from '@jt/shared';
import { ALERTAS, AHORA, decision, ids, prGuardado, prRemoto } from '../../../../test/datos';
import { PublicadorMemoria, RelojFijo } from '../../../../test/dobles';
import { crearProcesarEventoPr } from '../../../application/procesar-evento-pr';
import { crearAlmacenSqlite } from './almacen';

const MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), 'migraciones');
const abiertos: { cerrar: () => void }[] = [];
const temporales: string[] = [];
afterEach(() => {
  abiertos.splice(0).forEach((a) => a.cerrar());
  temporales.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const abrir = (ruta = ':memory:') => {
  const a = crearAlmacenSqlite(ruta);
  abiertos.push(a);
  return a;
};

describe('almacén SQLite', () => {
  it('empieza vacío (las migraciones crean las tablas)', () => {
    const a = abrir();
    expect([a.leerPrs(), a.leerDecisiones(), a.leerActividad(10)]).toEqual([[], [], []]);
  });

  it('guarda y actualiza PRs por repo y número, y decisiones por id', () => {
    const a = abrir();
    a.guardar({ prs: [prGuardado()], decisiones: [decision()] });
    a.guardar({ prs: [prGuardado({ ci: 'verde' }), prGuardado({ numero: 8 })], decisiones: [decision({ estado: 'archivada' })] });
    expect(a.leerPrs().map((p) => [p.numero, p.ci])).toEqual([[7, 'verde'], [8, 'sin_ci']]);
    expect(a.leerDecisiones()).toEqual([decision({ estado: 'archivada' })]);
  });

  it('borra PRs por repo y número sin tocar las decisiones que los citan (sin cascada: el historial queda completo)', () => {
    const a = abrir();
    const otro = 'https://github.com/johan/queda/pull/1';
    a.guardar({
      prs: [prGuardado(), prGuardado({ numero: 8, estado: 'fusionado', fusionado: AHORA }), prGuardado({ repo: 'johan/queda', numero: 1, url: otro })],
      decisiones: [decision()],
    });
    const cerrada = decision({
      estado: 'cerrada', eleccion: 'fuera_de_seguimiento', resueltaEn: AHORA,
      resultado: 'El repositorio johan/prueba ya no está en el seguimiento de la fábrica.',
    });
    a.guardar({ decisiones: [cerrada], borrar: { prs: [{ repo: 'johan/prueba', numero: 7 }] } });
    expect(a.leerPrs().map((p) => `${p.repo}#${p.numero}`)).toEqual(['johan/prueba#8', 'johan/queda#1']);
    // La tarjeta cerrada sigue con su título, su motivo y el enlace al PR.
    expect(a.leerHistorial(10)).toEqual([cerrada]);
    expect(a.leerHistorial(10)[0]).toMatchObject({
      titulo: 'PR #7: Agregar botón de exportar', prUrl: 'https://github.com/johan/prueba/pull/7',
      resultado: 'El repositorio johan/prueba ya no está en el seguimiento de la fábrica.',
    });
  });

  it('Actividad sale de la más reciente a la más vieja, con límite', () => {
    const a = abrir();
    const linea = (n: number) => ({ id: `a-${n}`, fecha: AHORA, areaId: 'devsecops' as const, texto: `línea ${n}` });
    a.guardar({ actividad: [linea(1), linea(2)] });
    a.guardar({ actividad: [linea(3)] });
    expect(a.leerActividad(2).map((l) => l.texto)).toEqual(['línea 3', 'línea 2']);
  });

  it('una transacción que falla no deja nada a medias', () => {
    const a = abrir();
    const repetida = { id: 'a-1', fecha: AHORA, areaId: 'devsecops' as const, texto: 'x' };
    a.guardar({ actividad: [repetida] });
    expect(() => a.guardar({ prs: [prGuardado()], actividad: [repetida] })).toThrow();
    expect(a.leerPrs()).toEqual([]);
  });

  it('el historial trae las resueltas, archivadas y cerradas, de la más reciente a la más vieja, con límite', () => {
    const a = abrir();
    a.guardar({ decisiones: [
      decision({ id: 'pendiente' }),
      decision({ id: 'resuelta', estado: 'resuelta', resueltaEn: '2026-10-20T09:00', resultado: 'Atendida por Johan.' }),
      decision({ id: 'archivada', estado: 'archivada', resueltaEn: '2026-10-20T09:30' }),
      decision({ id: 'cerrada', estado: 'cerrada', resueltaEn: '2026-10-19T09:00', resultado: 'Fusionado en GitHub.' }),
    ] });
    expect(a.leerHistorial(10).map((d) => d.id)).toEqual(['archivada', 'resuelta', 'cerrada']);
    expect(a.leerHistorial(2).map((d) => d.id)).toEqual(['archivada', 'resuelta']);
    expect(a.leerHistorial(10)[1].resultado).toBe('Atendida por Johan.');
  });

  it('la migración pasa a "cerrada" las tarjetas que la fase 7 cerró por GitHub, con su motivo', () => {
    // Base de la fase 7: solo la primera migración, con tarjetas cerradas por GitHub.
    const dir = mkdtempSync(join(tmpdir(), 'jt-migracion-'));
    temporales.push(dir);
    const ruta = join(dir, 'fabrica.db');
    const fase7 = join(dir, 'migraciones');
    mkdirSync(join(fase7, 'meta'), { recursive: true });
    copyFileSync(join(MIGRACIONES, '0000_inicial.sql'), join(fase7, '0000_inicial.sql'));
    const journal = JSON.parse(readFileSync(join(MIGRACIONES, 'meta', '_journal.json'), 'utf8'));
    writeFileSync(join(fase7, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
    const sqlite = new Database(ruta);
    migrate(drizzle(sqlite), { migrationsFolder: fase7 });
    const viejas = [
      decision({ id: 'fusionado', estado: 'resuelta', eleccion: 'fusionado_en_github', resueltaEn: '2026-10-19T09:00' }),
      decision({ id: 'cerrado', estado: 'archivada', eleccion: 'cerrado_en_github', resueltaEn: '2026-10-19T10:00' }),
      decision({ id: 'archivada', estado: 'archivada', eleccion: 'archivar', resueltaEn: '2026-10-19T11:00' }),
    ];
    const insertar = sqlite.prepare('INSERT INTO decisiones (id, estado, creada, datos) VALUES (?, ?, ?, ?)');
    for (const d of viejas) insertar.run(d.id, d.estado, d.creada, JSON.stringify(d));
    sqlite.close();

    const a = abrir(ruta);
    const porId = Object.fromEntries(a.leerHistorial(10).map((d) => [d.id, d]));
    expect(porId.fusionado).toMatchObject({ estado: 'cerrada', resultado: 'Fusionado en GitHub.' });
    expect(porId.cerrado).toMatchObject({ estado: 'cerrada', resultado: 'Cerrado en GitHub sin fusionar.' });
    expect(porId.archivada).toMatchObject({ estado: 'archivada', eleccion: 'archivar' });
    expect(a.leerHistorial(10).map((d) => d.id)).toEqual(['archivada', 'cerrado', 'fusionado']);
  });

  it('guarda la conversación abierta de un personaje y la deja de leer al cerrarla', () => {
    const a = abrir();
    const c = { id: 'c-1', coordinadorId: 'mariana', mensajes: [{ rol: 'gerente' as const, texto: 'Hola', fecha: AHORA }], resumida: false, estado: 'abierta' as const, resumidoHasta: 0, actualizada: AHORA };
    a.guardar({ conversaciones: [c] });
    expect(a.leerConversacion('mariana')).toEqual(c);
    expect(a.leerConversacionesAbiertas()).toHaveLength(1);
    a.guardar({ conversaciones: [{ ...c, estado: 'cerrada', resumida: true }] });
    expect(a.leerConversacion('mariana')).toBeNull();
    expect(a.leerConversacionPorId(c.id)!.estado).toBe('cerrada');            // la cerrada se puede leer por su id
    expect(a.leerConversacionPorId('c-no')).toBeNull();
    expect(a.leerConversacionesAbiertas()).toEqual([]);
  });

  it('memorias por personaje; juntas con la activa aparte; consumo desde una fecha; ajustes por clave', () => {
    const a = abrir();
    const m = (id: string, coordinadorId: string) => ({ id, coordinadorId, tipo: 'hecho' as const, contenido: id, importancia: 3, fecha: AHORA });
    a.guardar({ memorias: [m('m1', 'mariana'), m('m2', 'luisa')] });
    expect(a.leerMemorias('mariana').map((x) => x.id)).toEqual(['m1']);
    const j = { id: 'j-1', participantes: ['mariana'], estado: 'en_curso' as const, mensajes: [], inicio: AHORA };
    a.guardar({ juntas: [j] });
    expect(a.leerJuntaActiva()).toEqual(j);
    a.guardar({ juntas: [{ ...j, estado: 'terminada', fin: AHORA }] });
    expect(a.leerJuntaActiva()).toBeNull();
    expect(a.leerJunta('j-1')!.estado).toBe('terminada');
    a.guardar({ juntas: [{ ...j, id: 'j-2', estado: 'terminada', inicio: '2026-10-21T09:00' }, { ...j, id: 'j-3', inicio: '2026-10-22T09:00' }] });
    expect(a.leerJuntas(10).map((x) => x.id)).toEqual(['j-2', 'j-1']);     // solo las terminadas, la más reciente primero
    expect(a.leerJuntas(1).map((x) => x.id)).toEqual(['j-2']);
    a.guardar({ memorias: [{ ...m('m3', 'mariana'), origenId: 'j-2' }] });
    expect(a.leerMemorias('mariana').find((x) => x.id === 'm3')!.origenId).toBe('j-2');
    a.guardar({ borrar: { juntas: ['j-2'], memorias: ['m3'] } });
    expect(a.leerJunta('j-2')).toBeNull();
    expect(a.leerJunta('j-1')).not.toBeNull();
    expect(a.leerMemorias('mariana').map((x) => x.id)).toEqual(['m1']);
    const r = { uso: 'conversacion' as const, modelo: 'claude-sonnet-5-5', entrada: 1, salida: 2, cacheEscritura: 3, cacheLectura: 4 };
    a.guardar({ consumo: [{ ...r, fecha: '2026-10-18T10:00', personajeId: 'mariana' }, { ...r, fecha: AHORA }] });
    expect(a.leerConsumo('2026-10-19T00:00')).toEqual([{ ...r, fecha: AHORA }]);
    expect(a.leerAjuste('x')).toBeNull();
    a.guardar({ ajustes: { x: { fecha: AHORA, estado: 'ok' } } });
    a.guardar({ ajustes: { x: { fecha: AHORA, estado: 'invalido' } } });
    expect(a.leerAjuste('x')).toEqual({ fecha: AHORA, estado: 'invalido' });
  });

  it('guarda hallazgos e issues de Sentry por id, y los actualiza', () => {
    const a = abrir();
    expect(a.leerHallazgos()).toEqual([]);
    expect(a.leerIssues()).toEqual([]);
    const h: Hallazgo = { id: 'h-1', origen: 'auditoria', severidad: 'media', titulo: 'Total sin envío', detalle: 'El total ignora el envío.', repo: 'JohanTaborda/factory-pruebas', archivo: 'src/carrito.ts', linea: 42, estado: 'nuevo', fecha: '2026-12-18T09:00' };
    const i: IssueSentry = { id: 's-9', titulo: 'TypeError: x is undefined', repo: 'JohanTaborda/factory-pruebas', usuarios24h: 12, eventos24h: 40, sobreUmbral: true, estado: 'abierto', visto: '2026-12-18T09:05' };
    a.guardar({ hallazgos: [h], issues: [i] });
    a.guardar({ hallazgos: [{ ...h, estado: 'descartado', motivoCierre: 'No aplica.' }], issues: [{ ...i, estado: 'resuelto', hallazgoId: 'h-1' }] });
    expect(a.leerHallazgos()).toEqual([{ ...h, estado: 'descartado', motivoCierre: 'No aplica.' }]);
    expect(a.leerIssues()).toEqual([{ ...i, estado: 'resuelto', hallazgoId: 'h-1' }]);
  });

  it('los datos sobreviven a un reinicio y el motor funciona sobre SQLite', () => {
    const dir = mkdtempSync(join(tmpdir(), 'jt-almacen-'));
    temporales.push(dir);
    const ruta = join(dir, 'fabrica.db');
    const a = abrir(ruta);
    crearProcesarEventoPr({ almacen: a, publicador: new PublicadorMemoria(), reloj: new RelojFijo(), alertas: ALERTAS, nuevoId: ids() })({ tipo: 'pr', pr: prRemoto() });
    a.cerrar();
    abiertos.pop();
    const b = abrir(ruta);
    expect(b.leerPrs()).toHaveLength(1);
    expect(b.leerDecisiones().map((d) => d.tipo)).toEqual(['revisar_pr']);
    expect(b.leerActividad(10)).toHaveLength(2);
  });
});

describe('salud y respaldo de la base', () => {
  it('comprobar contesta con la base abierta y falla con la base cerrada', () => {
    const a = crearAlmacenSqlite(':memory:');
    expect(() => a.comprobar()).not.toThrow();
    a.cerrar();
    expect(() => a.comprobar()).toThrow();
  });

  it('respalda una copia consistente con la API de SQLite, que se abre con sus datos', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jt-respaldo-'));
    temporales.push(dir);
    const a = abrir(join(dir, 'fabrica.db'));
    a.guardar({ prs: [prGuardado()], decisiones: [decision()] });
    await a.respaldar(join(dir, 'copia.db'));
    const copia = crearAlmacenSqlite(join(dir, 'copia.db'));
    abiertos.push(copia);
    expect(copia.leerPrs()).toEqual(a.leerPrs());
    expect(copia.leerDecisiones()).toEqual(a.leerDecisiones());
  });
});
