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
    expect(foto.pendientes).toEqual({ errores: 13, hallazgos: 13 });
    expect(foto.prs).toHaveLength(1);
    expect(foto.decisiones).toHaveLength(1);
    expect(foto.actividad).toHaveLength(2);
    expect(foto.alertas).toEqual(ALERTAS);
    expect(foto.costos).toEqual(COSTOS);
    expect(foto.ritmo).toHaveLength(6);
    // Nada inventado: sin corridas ni peticiones todavía, y sin hallazgos ni issues hasta su fase.
    expect([foto.corridas, foto.hallazgos, foto.issues, foto.peticiones, foto.repos]).toEqual([[], [], [], [], []]);
    expect(foto.ahora).toEqual({});
  });

  it('la foto trae las peticiones, las corridas, los repositorios para elegir y lo que hace cada persona ahora', () => {
    const almacen = new AlmacenMemoria();
    const reloj = new RelojFijo();
    almacen.ajustes['github.seguidos'] = ['johan/tienda'];
    almacen.guardar({
      peticiones: [{ id: 'p-1', texto: 'Arreglar el pago', modo: 'ajuste', archivos: [], repo: 'johan/tienda', carrilId: 'ajuste', areaDestinoId: 'producto', estado: 'recibida', fecha: AHORA }],
      corridas: [{ id: 'c-1', carrilId: 'ajuste', peticionId: 'p-1', pasoActual: 0, intentosPaso: 0, estado: 'en_curso', tokens: 0, inicio: AHORA }],
    });
    const servidor = () => ({ github: 'ok' as const });
    const foto = crearConsultas({ almacen, reloj, alertas: ALERTAS, costos: COSTOS, servidor, ahora: () => ({ juan: 'Arma el brief' }) }).foto();
    expect(foto.peticiones.map((p) => p.id)).toEqual(['p-1']);
    expect(foto.corridas.map((c) => c.id)).toEqual(['c-1']);
    expect(foto.repos).toEqual(['johan/tienda']);
    expect(foto.ahora).toEqual({ juan: 'Arma el brief' });
    expect(foto.metricas.corridasEnCurso).toBe(1);
  });

  it('el tiempo de ciclo y las pruebas en verde salen también de las corridas ya cerradas', () => {
    const almacen = new AlmacenMemoria();
    const reloj = new RelojFijo();
    const registro = (pasoId: string, fin: string) => ({ pasoId, agenteId: 'brayan', inicio: '2026-10-15T10:00', fin, resultado: 'ok' as const, resumen: '', archivos: [], tokens: 0 });
    almacen.guardar({ corridas: [{ id: 'c-1', carrilId: 'ajuste', pasoActual: 7, intentosPaso: 0, estado: 'terminada', tokens: 0, inicio: '2026-10-15T10:00', fin: '2026-10-15T18:00',
      registro: [registro('aj-suite', '2026-10-15T14:00'), registro('aj-pr', '2026-10-15T16:00')] }] });
    const foto = crearConsultas({ almacen, reloj, alertas: ALERTAS, costos: COSTOS, servidor: () => ({ github: 'ok' as const }) }).foto();
    expect(foto.metricas).toMatchObject({ corridasEnCurso: 0, tiempoCicloHoras: 6, pruebasVerdePrimera: 100 });
    expect(foto.ritmo.at(-1)).toMatchObject({ cicloHoras: 6 });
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
