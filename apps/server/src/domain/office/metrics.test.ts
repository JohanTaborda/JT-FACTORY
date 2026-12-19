import { describe, expect, it } from 'vitest';
import type { Corrida, Hallazgo } from '@jt/shared';
import { AHORA, decision, prGuardado } from '../../../test/datos';
import { calcularMetricas, FUENTES_PENDIENTES, ritmoEntregas } from './metrics';

describe('métricas de la barra superior', () => {
  it('sin datos todo está en cero y la fecha es la del reloj', () => {
    expect(calcularMetricas({ prs: [], decisiones: [] }, AHORA)).toEqual({
      fecha: AHORA, corridasEnCurso: 0, corridasEnCola: 0, prsPorRevisar: 0, prMasAntiguoDias: 0, entregadoSemana: 0,
      erroresProduccion: 0, usuariosAfectados24h: 0, hallazgosAbiertos: 0, hallazgosCriticos: 0, usoPlanSemana: 0, esperanAJohan: 0,
    });
  });

  it('PRs por revisar: abiertos y sin borradores, sin importar el CI; días del más antiguo', () => {
    const prs = [
      prGuardado({ numero: 1, ci: 'rojo', abierto: '2026-10-17T09:00' }),
      prGuardado({ numero: 2, ci: 'sin_ci' }),
      prGuardado({ numero: 3, borrador: true, abierto: '2026-10-01T09:00' }),
      prGuardado({ numero: 4, estado: 'fusionado', fusionado: '2026-10-19T08:00' }),
      prGuardado({ numero: 5, estado: 'cerrado', cerrado: '2026-10-19T08:00' }),
    ];
    const m = calcularMetricas({ prs, decisiones: [] }, AHORA);
    expect(m.prsPorRevisar).toBe(2);
    expect(m.prMasAntiguoDias).toBe(3);
  });

  it('Entregado (semana): fusionados desde el lunes a las 00:00 de Bogotá', () => {
    const prs = [
      prGuardado({ numero: 1, estado: 'fusionado', fusionado: '2026-10-19T00:00' }),
      prGuardado({ numero: 2, estado: 'fusionado', fusionado: '2026-10-20T09:59' }),
      prGuardado({ numero: 3, estado: 'fusionado', fusionado: '2026-10-18T23:59' }),
      prGuardado({ numero: 4, estado: 'cerrado', cerrado: '2026-10-20T08:00' }),
    ];
    expect(calcularMetricas({ prs, decisiones: [] }, AHORA).entregadoSemana).toBe(2);
  });

  it('Esperan a Johan: solo las decisiones pendientes', () => {
    const decisiones = [decision({ id: 'a' }), decision({ id: 'b', estado: 'archivada' }), decision({ id: 'c', estado: 'resuelta' }), decision({ id: 'd' })];
    expect(calcularMetricas({ prs: [], decisiones }, AHORA).esperanAJohan).toBe(2);
  });

  it('En curso: las corridas trabajando ahora y las que esperan en cola (no las que esperan a Johan ni las cerradas)', () => {
    const corrida = (id: string, estado: Corrida['estado']): Corrida => ({ id, carrilId: 'ajuste', pasoActual: 0, intentosPaso: 0, estado, tokens: 0, inicio: AHORA });
    const corridas = [corrida('c-1', 'en_curso'), corrida('c-2', 'en_cola'), corrida('c-3', 'en_cola'), corrida('c-4', 'esperando_aprobacion'), corrida('c-5', 'terminada')];
    expect(calcularMetricas({ prs: [], decisiones: [], corridas }, AHORA)).toMatchObject({ corridasEnCurso: 1, corridasEnCola: 2 });
  });

  it('marca las fuentes que se conectan en fases posteriores (los hallazgos ya están conectados)', () => {
    expect(FUENTES_PENDIENTES).toEqual({ errores: 13 });
  });

  it('Hallazgos abiertos: los nuevos y los que están en corrección; críticos aparte', () => {
    const h = (id: string, estado: Hallazgo['estado'], severidad: Hallazgo['severidad'] = 'media'): Hallazgo => ({ id, origen: 'auditoria', severidad, titulo: id, detalle: 'x', repo: 'r/r', estado, fecha: AHORA });
    const hallazgos = [h('a', 'nuevo'), h('b', 'aprobado', 'critica'), h('c', 'descartado', 'critica'), h('d', 'corregido')];
    expect(calcularMetricas({ prs: [], decisiones: [], hallazgos }, AHORA)).toMatchObject({ hallazgosAbiertos: 2, hallazgosCriticos: 1 });
  });

  it('Uso del plan: el porcentaje del consumo de la semana', () => {
    expect(calcularMetricas({ prs: [], decisiones: [], usoPlan: 42.5 }, AHORA).usoPlanSemana).toBe(42.5);
    expect(calcularMetricas({ prs: [], decisiones: [] }, AHORA).usoPlanSemana).toBe(0);
  });
});

describe('ritmo de entregas', () => {
  it('cuenta los fusionados de las semanas anteriores, de la más vieja a la más reciente', () => {
    const prs = [
      prGuardado({ numero: 1, estado: 'fusionado', fusionado: '2026-10-12T10:00' }),
      prGuardado({ numero: 2, estado: 'fusionado', fusionado: '2026-10-18T23:00' }),
      prGuardado({ numero: 3, estado: 'fusionado', fusionado: '2026-10-06T10:00' }),
      prGuardado({ numero: 4, estado: 'fusionado', fusionado: '2026-10-19T10:00' }),  // esta semana: no va
      prGuardado({ numero: 5, estado: 'cerrado', cerrado: '2026-10-13T10:00' }),
    ];
    expect(ritmoEntregas(prs, AHORA, 3)).toEqual([
      { inicio: '2026-09-28', fusionados: 0 },
      { inicio: '2026-10-05', fusionados: 1 },
      { inicio: '2026-10-12', fusionados: 2 },
    ]);
  });
});

describe('tiempo de ciclo y pruebas en verde (con las corridas reales)', () => {
  type Paso = [pasoId: string, resultado: 'ok' | 'rechazado' | 'fallo', fin: string];
  const corrida = (id: string, inicio: string, pasos: Paso[]): Corrida => ({
    id, carrilId: 'ajuste', pasoActual: 0, intentosPaso: 0, estado: 'terminada', tokens: 0, inicio,
    registro: pasos.map(([pasoId, resultado, fin]) => ({ pasoId, agenteId: 'brayan', inicio, fin, resultado, resumen: '', archivos: [], tokens: 0 })),
  });
  const CORRIDAS = [
    // 6 h del pedido al PR; la suite pasa a la primera.
    corrida('c-1', '2026-10-15T10:00', [['aj-suite', 'ok', '2026-10-15T14:00'], ['aj-pr', 'ok', '2026-10-15T16:00']]),
    // 24 h; la suite falla una vez (un error técnico del agente no cuenta) y pasa a la segunda.
    corrida('c-2', '2026-10-10T08:00', [['nf-suite', 'fallo', '2026-10-10T20:00'], ['nf-suite', 'rechazado', '2026-10-10T21:00'], ['nf-suite', 'ok', '2026-10-11T06:00'], ['nf-pr', 'ok', '2026-10-11T08:00']]),
    // Su PR quedó listo hace más de 30 días: no cuenta para el ciclo; su suite tampoco.
    corrida('c-3', '2026-09-01T08:00', [['co-suite', 'ok', '2026-09-01T09:00'], ['co-pr', 'ok', '2026-09-01T10:00']]),
    // Pasó la suite a la primera, pero todavía no tiene PR.
    corrida('c-4', '2026-10-19T08:00', [['aj-suite', 'ok', '2026-10-19T09:00']]),
    // Sin suite ni PR: no cuenta.
    corrida('c-5', '2026-10-19T08:00', []),
  ];

  it('tiempo de ciclo: promedio de horas del pedido al PR listo, en los últimos 30 días', () => {
    expect(calcularMetricas({ prs: [], decisiones: [], corridas: CORRIDAS }, AHORA).tiempoCicloHoras).toBe(15);
  });

  it('pruebas en verde: el porcentaje de corridas cuya suite pasó a la primera, en los últimos 30 días', () => {
    expect(calcularMetricas({ prs: [], decisiones: [], corridas: CORRIDAS }, AHORA).pruebasVerdePrimera).toBe(67);
  });

  it('sin corridas con PR ni suite, los dos quedan sin valor (se muestra "—", nunca un número inventado)', () => {
    const m = calcularMetricas({ prs: [], decisiones: [], corridas: [CORRIDAS[4]] }, AHORA);
    expect(m.tiempoCicloHoras).toBeUndefined();
    expect(m.pruebasVerdePrimera).toBeUndefined();
  });

  it('el ritmo de entregas lleva el tiempo de ciclo de cada semana en que hubo PRs listos', () => {
    const prs = [prGuardado({ numero: 1, estado: 'fusionado', fusionado: '2026-10-12T10:00' })];
    expect(ritmoEntregas(prs, AHORA, 3, CORRIDAS)).toEqual([
      { inicio: '2026-09-28', fusionados: 0 },
      { inicio: '2026-10-05', fusionados: 0, cicloHoras: 24 },
      { inicio: '2026-10-12', fusionados: 1, cicloHoras: 6 },
    ]);
  });
});
