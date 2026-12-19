import { describe, expect, it } from 'vitest';
import type { Carril, Corrida } from '@jt/shared';
import { planificarCola, retomarCorridas, siguienteIdCorrida, type ReglasCola } from './cola';

const carril = (id: Carril['id'], nombre: string, topeSemanal: number): Carril => ({ id, nombre, topeSemanal, maxOpcionales: 2, pasos: [] });
const CARRILES = [carril('ajuste', 'Ajuste', 2), carril('nueva_funcion', 'Nueva función', 1), carril('investigar', 'Investigar', 5)];

// Miércoles 16 de diciembre de 2026; la semana empezó el lunes 14.
const AHORA = '2026-12-16T10:00';

let n = 0;
const corrida = (c: Partial<Corrida> = {}): Corrida => ({
  id: `c-${++n}`, carrilId: 'ajuste', pasoActual: 0, intentosPaso: 0, estado: 'en_cola', tokens: 0, inicio: '2026-12-16T09:00', ...c,
});

const reglas = (r: Partial<ReglasCola> = {}): ReglasCola => ({ maxEnCurso: 2, carriles: CARRILES, enPausa: false, ...r });

describe('cola de corridas', () => {
  it('saca de la cola en orden de llegada, hasta 2 a la vez', () => {
    const a = corrida({ inicio: '2026-12-16T09:05', carrilId: 'investigar' });
    const b = corrida({ inicio: '2026-12-16T09:01', carrilId: 'investigar' });
    const c = corrida({ inicio: '2026-12-16T09:03', carrilId: 'investigar' });
    const plan = planificarCola([a, b, c], AHORA, reglas());
    expect(plan.iniciar).toEqual([b.id, c.id]);
    expect(plan.esperas[a.id]).toMatch(/2 corridas en curso/);
  });

  it('la revisión de Auditoría ocupa un lugar: con ella en marcha sale solo una corrida', () => {
    const a = corrida({ inicio: '2026-12-16T09:01', carrilId: 'investigar' });
    const b = corrida({ inicio: '2026-12-16T09:02', carrilId: 'investigar' });
    const plan = planificarCola([a, b], AHORA, { ...reglas(), ocupadosFuera: 1 });
    expect(plan.iniciar).toEqual([a.id]);
    expect(plan.esperas[b.id]).toMatch(/revisión de Auditoría/);
  });

  it('las que ya están en curso ocupan su lugar; las que esperan a Johan no', () => {
    const enCurso = corrida({ estado: 'en_curso', carrilId: 'investigar', arranque: '2026-12-16T08:00' });
    const esperando = corrida({ estado: 'esperando_aprobacion', carrilId: 'investigar', arranque: '2026-12-16T08:00' });
    const nueva = corrida({ carrilId: 'investigar' });
    const otra = corrida({ carrilId: 'investigar', inicio: '2026-12-16T09:30' });
    const plan = planificarCola([enCurso, esperando, nueva, otra], AHORA, reglas());
    expect(plan.iniciar).toEqual([nueva.id]);
    expect(plan.esperas[otra.id]).toMatch(/2 corridas en curso/);
  });

  it('respeta el tope semanal de cada carril; las de la semana pasada no cuentan', () => {
    const pasada = corrida({ estado: 'terminada', arranque: '2026-12-11T10:00' });
    const estaSemana = corrida({ estado: 'terminada', arranque: '2026-12-14T10:00' });
    const nueva = corrida();
    const otra = corrida({ inicio: '2026-12-16T09:10' });
    const plan = planificarCola([pasada, estaSemana, nueva, otra], AHORA, reglas());
    expect(plan.iniciar).toEqual([nueva.id]);
    expect(plan.esperas[otra.id]).toBe('Ajuste llegó a su tope de 2 corridas esta semana: sigue el lunes.');
  });

  it('un carril sin tope semanal nunca espera por cuántas corridas lleva', () => {
    const sinTope: Carril = { id: 'ajuste', nombre: 'Ajuste', maxOpcionales: 2, pasos: [] };
    const hechas = Array.from({ length: 9 }, (_, i) => corrida({ estado: 'terminada', arranque: `2026-12-15T1${i}:00` }));
    const nueva = corrida();
    const plan = planificarCola([...hechas, nueva], AHORA, { ...reglas(), carriles: [sinTope] });
    expect(plan.iniciar).toEqual([nueva.id]);
    expect(plan.esperas).toEqual({});
  });

  it('una corrida que ya arrancó esta semana no vuelve a contar al retomarse', () => {
    const una = corrida({ carrilId: 'nueva_funcion', estado: 'terminada', arranque: '2026-12-15T10:00' });
    const retomada = corrida({ carrilId: 'nueva_funcion', arranque: '2026-12-16T08:00', pasoActual: 2 });
    expect(planificarCola([una, retomada], AHORA, reglas()).iniciar).toEqual([retomada.id]);
  });

  it('las canceladas sin arrancar no cuentan para el tope', () => {
    const cancelada = corrida({ carrilId: 'nueva_funcion', estado: 'cancelada' });
    const nueva = corrida({ carrilId: 'nueva_funcion' });
    expect(planificarCola([cancelada, nueva], AHORA, reglas()).iniciar).toEqual([nueva.id]);
  });

  it('con el plan al 100 % nada sale de la cola', () => {
    const nueva = corrida();
    const plan = planificarCola([nueva], AHORA, reglas({ enPausa: true }));
    expect(plan.iniciar).toEqual([]);
    expect(plan.esperas[nueva.id]).toMatch(/uso del plan/i);
  });

  it('un paso que todavía no se puede ejecutar espera con su motivo y no ocupa lugar', () => {
    const bloqueada = corrida({ pasoActual: 1, inicio: '2026-12-16T08:00' });
    const nueva = corrida({ carrilId: 'investigar' });
    const plan = planificarCola([bloqueada, nueva], AHORA, reglas({
      pasoPendiente: (c) => (c.pasoActual > 0 ? 'Este paso llega en la parte 2 de la fase 11.' : null),
    }));
    expect(plan.iniciar).toEqual([nueva.id]);
    expect(plan.esperas[bloqueada.id]).toBe('Este paso llega en la parte 2 de la fase 11.');
  });

  it('solo informa la espera si cambió', () => {
    const nueva = corrida({ motivoEspera: 'El uso del plan llegó al tope de la semana: los carriles siguen cuando se renueve el lunes.' });
    expect(planificarCola([nueva], AHORA, reglas({ enPausa: true })).esperas).toEqual({});
  });
});

describe('retomar al arrancar', () => {
  it('las corridas que estaban en curso vuelven a la cola en el mismo paso', () => {
    const enCurso = corrida({ estado: 'en_curso', pasoActual: 3, arranque: '2026-12-16T08:00' });
    const esperando = corrida({ estado: 'esperando_aprobacion' });
    const r = retomarCorridas([enCurso, esperando]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: enCurso.id, estado: 'en_cola', pasoActual: 3, arranque: '2026-12-16T08:00' });
    expect(r[0].motivoEspera).toMatch(/reinició/);
  });
});

describe('número de la corrida', () => {
  it('sigue al mayor que existe', () => {
    expect(siguienteIdCorrida([])).toBe('c-1');
    expect(siguienteIdCorrida([corrida({ id: 'c-9' }), corrida({ id: 'c-12' })])).toBe('c-13');
  });
});
