import { describe, expect, it } from 'vitest';
import type { Corrida } from '@jt/shared';
import { gruposDeCorridas, progreso } from './gruposCorridas';

const corrida = (c: Partial<Corrida>): Corrida => ({
  id: 'c-1', carrilId: 'ajuste', pasoActual: 0, intentosPaso: 0, estado: 'en_curso', tokens: 0,
  inicio: '2026-12-17T10:00:00', ...c,
});

describe('corridas en el celular', () => {
  const ahora = new Date('2026-12-17T21:00:00');

  it('separa en curso, en cola y terminadas hoy, la más reciente primero', () => {
    const g = gruposDeCorridas([
      corrida({ id: 'c-1', estado: 'en_curso', inicio: '2026-12-17T09:00:00' }),
      corrida({ id: 'c-2', estado: 'esperando_aprobacion', inicio: '2026-12-17T11:00:00' }),
      corrida({ id: 'c-3', estado: 'en_cola' }),
      corrida({ id: 'c-4', estado: 'terminada', fin: '2026-12-17T12:00:00' }),
    ], ahora);
    expect(g.enCurso.map((c) => c.id)).toEqual(['c-2', 'c-1']);
    expect(g.enCola.map((c) => c.id)).toEqual(['c-3']);
    expect(g.terminadasHoy.map((c) => c.id)).toEqual(['c-4']);
  });

  it('una corrida que terminó ayer no aparece', () => {
    const g = gruposDeCorridas([corrida({ estado: 'terminada', fin: '2026-12-16T23:30:00' })], ahora);
    expect(g.terminadasHoy).toEqual([]);
  });

  it('un Ajuste en Desarrollo va en el paso 3 de 7, con quien lo implementa', () => {
    const p = progreso(corrida({ pasoActual: 2, especialista: 'camila' }), []);
    expect(p).toEqual({ paso: 3, total: 7, nombre: 'Implementación', quien: 'camila' });
  });

  it('en cola nadie trabaja todavía', () => {
    expect(progreso(corrida({ estado: 'en_cola' }), []).quien).toBeNull();
  });
});
