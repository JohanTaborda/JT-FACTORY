import { describe, expect, it } from 'vitest';
import { decision } from '../../test/datos';
import { avisoDe, debeAvisar } from './avisos';

describe('qué decisiones avisan al celular', () => {
  it('avisan las que esperan a Johan en una corrida', () => {
    for (const tipo of ['preguntas_brief', 'aprobar_spec', 'revisar_pr', 'reintentos_agotados'] as const) {
      expect(debeAvisar(decision({ tipo }))).toBe(true);
    }
  });

  it('una alerta solo avisa si es urgente', () => {
    expect(debeAvisar(decision({ tipo: 'alerta', prioridad: 'urgente' }))).toBe(true);
    expect(debeAvisar(decision({ tipo: 'alerta', prioridad: 'alta' }))).toBe(false);
  });

  it('un hallazgo solo avisa si es crítico (urgente)', () => {
    expect(debeAvisar(decision({ tipo: 'hallazgo', prioridad: 'urgente' }))).toBe(true);
    expect(debeAvisar(decision({ tipo: 'hallazgo', prioridad: 'alta' }))).toBe(false);
    expect(avisoDe(decision({ tipo: 'hallazgo', prioridad: 'urgente' })).titulo).toBe('Hallazgo crítico');
  });

  it('propuestas y campañas no avisan', () => {
    for (const tipo of ['propuesta', 'aprobar_campana'] as const) {
      expect(debeAvisar(decision({ tipo, prioridad: 'urgente' }))).toBe(false);
    }
  });
});

describe('qué dice el aviso', () => {
  it('lleva el tipo legible, el título recortado y el id para abrir la tarjeta; nada más', () => {
    const d = decision({ id: 'd-7', tipo: 'revisar_pr', titulo: 'x'.repeat(200), areaOrigenId: 'devsecops', contexto: 'secreto', enlaces: [{ texto: 'a', url: 'https://b' }] });
    const a = avisoDe(d);
    expect(a.titulo).toBe('Revisar PR');
    expect(a.cuerpo).toHaveLength(120);
    expect(a.cuerpo.endsWith('…')).toBe(true);
    expect(a).toEqual({ titulo: 'Revisar PR', cuerpo: a.cuerpo, decisionId: 'd-7', area: 'devsecops' });
  });

  it('un título corto va entero', () => {
    expect(avisoDe(decision({ tipo: 'preguntas_brief', titulo: 'Página para Delta' })).cuerpo).toBe('Página para Delta');
  });
});
