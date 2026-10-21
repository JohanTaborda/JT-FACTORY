import { describe, expect, it } from 'vitest';
import type { Costos } from '@jt/shared';
import { ALERTAS, AHORA, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearConsultas } from './consultar-metricas';
import { crearProcesarEventoPr } from './procesar-evento-pr';

const COSTOS: Costos = { moneda: 'USD', costos: [{ concepto: 'Servidor', mensual: 12 }] };

describe('caso de uso: consultar la foto y las métricas', () => {
  it('la foto trae métricas, niveles, fuentes pendientes, PRs, decisiones y Actividad reales', () => {
    const almacen = new AlmacenMemoria();
    const reloj = new RelojFijo();
    crearProcesarEventoPr({ almacen, publicador: new PublicadorMemoria(), reloj, alertas: ALERTAS, nuevoId: ids() })({ tipo: 'pr', pr: prRemoto() });
    const foto = crearConsultas({ almacen, reloj, alertas: ALERTAS, costos: COSTOS }).foto();
    expect(foto.metricas).toMatchObject({ fecha: AHORA, prsPorRevisar: 1, esperanAJohan: 1 });
    expect(foto.niveles.esperan).toBe('ambar');
    expect(foto.pendientes).toEqual({ curso: 11, uso: 9, errores: 12, hallazgos: 12 });
    expect(foto.prs).toHaveLength(1);
    expect(foto.decisiones).toHaveLength(1);
    expect(foto.actividad).toHaveLength(2);
    expect(foto.alertas).toEqual(ALERTAS);
    expect(foto.costos).toEqual(COSTOS);
    expect(foto.ritmo).toHaveLength(6);
    // Nada inventado: sin corridas, hallazgos, issues ni peticiones hasta sus fases.
    expect([foto.corridas, foto.hallazgos, foto.issues, foto.peticiones, foto.repos]).toEqual([[], [], [], [], []]);
    expect(foto.ahora).toEqual({});
  });
});
