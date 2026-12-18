import { describe, expect, it } from 'vitest';
import type { Corrida } from '@jt/shared';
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

  it('marca las fuentes que se conectan en fases posteriores (En curso y Uso del plan ya están conectados)', () => {
    expect(FUENTES_PENDIENTES).toEqual({ errores: 13, hallazgos: 13 });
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
