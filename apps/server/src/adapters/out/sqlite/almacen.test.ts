import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ALERTAS, AHORA, decision, ids, prGuardado, prRemoto } from '../../../../test/datos';
import { PublicadorMemoria, RelojFijo } from '../../../../test/dobles';
import { crearProcesarEventoPr } from '../../../application/procesar-evento-pr';
import { crearAlmacenSqlite } from './almacen';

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
