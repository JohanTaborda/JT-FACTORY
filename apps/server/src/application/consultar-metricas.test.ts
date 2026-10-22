import { describe, expect, it } from 'vitest';
import type { Costos } from '@jt/shared';
import { ALERTAS, AHORA, decision, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearConsultas } from './consultar-metricas';
import { crearProcesarEventoPr } from './procesar-evento-pr';

const COSTOS: Costos = { moneda: 'USD', costos: [{ concepto: 'Servidor', mensual: 12 }] };

describe('caso de uso: consultar la foto y las métricas', () => {
  it('la foto trae métricas, niveles, fuentes pendientes, PRs, decisiones y Actividad reales', () => {
    const almacen = new AlmacenMemoria();
    const reloj = new RelojFijo();
    crearProcesarEventoPr({ almacen, publicador: new PublicadorMemoria(), reloj, alertas: ALERTAS, nuevoId: ids() })({ tipo: 'pr', pr: prRemoto() });
    const servidor = () => ({ github: 'invalido' as const, motivo: 'GitHub rechaza el token (401).' });
    const foto = crearConsultas({ almacen, reloj, alertas: ALERTAS, costos: COSTOS, servidor }).foto();
    expect(foto.servidor).toEqual({ github: 'invalido', motivo: 'GitHub rechaza el token (401).' });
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

describe('caso de uso: consultar el historial', () => {
  it('la foto trae las pendientes y el historial; historial() trae solo las que salieron de la bandeja, la más reciente primero', () => {
    const almacen = new AlmacenMemoria();
    almacen.guardar({ decisiones: [
      decision({ id: 'pendiente' }),
      decision({ id: 'vieja', estado: 'archivada', resueltaEn: '2026-10-19T09:00', resultado: 'Archivada por Johan.' }),
      decision({ id: 'nueva', estado: 'cerrada', resueltaEn: '2026-10-20T09:00', resultado: 'Fusionado en GitHub.' }),
    ] });
    const consultas = crearConsultas({ almacen, reloj: new RelojFijo(), alertas: ALERTAS, costos: COSTOS, servidor: () => ({ github: 'ok' }) });
    expect(consultas.foto().decisiones.map((d) => d.id).sort()).toEqual(['nueva', 'pendiente', 'vieja']);
    expect(consultas.historial().decisiones.map((d) => [d.id, d.estado, d.resultado])).toEqual([
      ['nueva', 'cerrada', 'Fusionado en GitHub.'],
      ['vieja', 'archivada', 'Archivada por Johan.'],
    ]);
  });
});
