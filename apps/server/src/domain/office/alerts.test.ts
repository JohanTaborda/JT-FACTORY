import { describe, expect, it } from 'vitest';
import type { Metricas } from '@jt/shared';
import { ALERTAS, AHORA, decision, prGuardado } from '../../../test/datos';
import { calcularNiveles, prioridadRevisarPr } from './alerts';
import { calcularMetricas, FUENTES_PENDIENTES } from './metrics';

const base = (cambios: Partial<Metricas> = {}) => ({ ...calcularMetricas({ prs: [], decisiones: [] }, AHORA), ...cambios });
const niveles = (o: { metricas?: Metricas; prs?: ReturnType<typeof prGuardado>[]; decisiones?: ReturnType<typeof decision>[] }) =>
  calcularNiveles({ metricas: o.metricas ?? base(), prs: o.prs ?? [], decisiones: o.decisiones ?? [], corridas: [] }, AHORA, ALERTAS, FUENTES_PENDIENTES);

describe('prioridad de "Revisar PR"', () => {
  it('media mientras el PR lleva 2 días o menos; alta después', () => {
    expect(prioridadRevisarPr(prGuardado({ abierto: '2026-10-18T10:00' }), AHORA, ALERTAS)).toBe('media');
    expect(prioridadRevisarPr(prGuardado({ abierto: '2026-10-18T09:59' }), AHORA, ALERTAS)).toBe('alta');
  });
});

describe('reglas de color de los contadores', () => {
  it('sin nada pendiente ningún contador está en rojo ni en ámbar', () => {
    expect(Object.values(niveles({})).every((n) => n === null)).toBe(true);
  });

  it('Fecha y hora y Entregado nunca se ponen en rojo', () => {
    const n = niveles({ metricas: base({ entregadoSemana: 0 }), decisiones: [decision({ prioridad: 'urgente' })] });
    expect(n.fecha).toBeNull();
    expect(n.entregado).toBeNull();
  });

  it('PRs por revisar: rojo si alguno abierto lleva más de 2 días', () => {
    const viejo = prGuardado({ abierto: '2026-10-18T09:59' });
    expect(niveles({ metricas: base({ prsPorRevisar: 1 }), prs: [viejo] }).prs).toBe('rojo');
    expect(niveles({ metricas: base({ prsPorRevisar: 1 }), prs: [prGuardado({ abierto: '2026-10-18T10:00' })] }).prs).toBeNull();
    expect(niveles({ prs: [prGuardado({ ...viejo, borrador: true })] }).prs).toBeNull();
  });

  it('Esperan a Johan: ámbar con pendientes normales; rojo con una urgente o de más de 24 h', () => {
    expect(niveles({ decisiones: [decision()] }).esperan).toBe('ambar');
    expect(niveles({ decisiones: [decision({ prioridad: 'urgente' })] }).esperan).toBe('rojo');
    expect(niveles({ decisiones: [decision({ creada: '2026-10-19T09:59' })] }).esperan).toBe('rojo');
    expect(niveles({ decisiones: [decision({ creada: '2026-10-19T10:00' })] }).esperan).toBe('ambar');
    expect(niveles({ decisiones: [decision({ estado: 'archivada', prioridad: 'urgente' })] }).esperan).toBeNull();
  });

  it('los contadores sin fuente conectada no se colorean aunque su valor lo pida', () => {
    const n = niveles({ metricas: base({ erroresProduccion: 3, hallazgosCriticos: 1, usoPlanSemana: 95 }) });
    expect([n.curso, n.errores, n.hallazgos, n.uso]).toEqual([null, null, null, null]);
    const conectadas = calcularNiveles(
      { metricas: base({ erroresProduccion: 3, hallazgosCriticos: 1, usoPlanSemana: 95 }), prs: [], decisiones: [], corridas: [] }, AHORA, ALERTAS, {});
    expect([conectadas.errores, conectadas.hallazgos, conectadas.uso]).toEqual(['rojo', 'rojo', 'rojo']);
  });
});
