import { describe, expect, it } from 'vitest';
import type { Corrida } from '@jt/shared';
import { corridasDeLaSemana, nivelUso, tokensPorCarril } from './calculosNumeros';

const corrida = (c: Partial<Corrida>): Corrida => ({
  id: 'c-1', carrilId: 'ajuste', pasoActual: 0, intentosPaso: 0, estado: 'terminada', tokens: 0, inicio: '2026-12-15T10:00', ...c,
});
const SEMANA = '2026-12-14T00:00';

describe('números del celular', () => {
  it('las corridas de la semana: las abiertas por su estado y las cerradas desde el lunes', () => {
    expect(corridasDeLaSemana([
      corrida({ id: 'a', estado: 'en_curso' }), corrida({ id: 'b', estado: 'en_cola' }), corrida({ id: 'c', estado: 'esperando_aprobacion' }),
      corrida({ id: 'd', estado: 'terminada', fin: '2026-12-16T10:00' }), corrida({ id: 'e', estado: 'terminada', fin: '2026-12-12T10:00' }),
      corrida({ id: 'f', estado: 'fallida', fin: '2026-12-15T10:00' }), corrida({ id: 'g', estado: 'cancelada', fin: '2026-12-14T00:00' }),
    ], SEMANA)).toEqual({ enCurso: 1, enCola: 1, esperan: 1, terminadas: 1, fallidas: 1, canceladas: 1 });
  });

  it('tokens por carril: cuántas terminaron, cuánto gastaron y el promedio, en el orden de los carriles', () => {
    expect(tokensPorCarril([
      corrida({ carrilId: 'ajuste', tokens: 100_000 }), corrida({ carrilId: 'ajuste', tokens: 300_000 }),
      corrida({ carrilId: 'nueva_funcion', tokens: 365_000 }), corrida({ carrilId: 'correccion', estado: 'cancelada', tokens: 50_000 }),
      corrida({ carrilId: 'correccion', estado: 'en_curso', tokens: 10_000 }),
    ])).toEqual([
      { carrilId: 'nueva_funcion', corridas: 1, tokens: 365_000, promedio: 365_000 },
      { carrilId: 'ajuste', corridas: 2, tokens: 400_000, promedio: 200_000 },
    ]);
  });

  it('el nivel del uso: bien, aviso desde el aviso y tope desde la pausa', () => {
    expect(nivelUso(47.6, 80, 100)).toBe('bien');
    expect(nivelUso(80, 80, 100)).toBe('aviso');
    expect(nivelUso(100, 80, 100)).toBe('tope');
  });
});
