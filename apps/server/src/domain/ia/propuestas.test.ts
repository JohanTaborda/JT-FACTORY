import { describe, expect, it } from 'vitest';
import type { Decision } from '@jt/shared';
import { extraerPropuestas } from '@jt/shared';
import { AHORA } from '../../../test/datos';
import { clavePropuesta, decisionesDePropuestas } from './propuestas';

describe('propuestas: la detección', () => {
  it('una línea "PROPUESTA: …" sale del texto y queda como propuesta', () => {
    expect(extraerPropuestas('Creo que conviene lanzar en noviembre.\n\nPROPUESTA: Lanzar la campaña de Delta el 3 de noviembre.')).toEqual({
      cuerpo: 'Creo que conviene lanzar en noviembre.',
      propuestas: ['Lanzar la campaña de Delta el 3 de noviembre.'],
    });
  });

  it('acepta negritas de Markdown, minúsculas y espacios', () => {
    expect(extraerPropuestas('Texto.\n**PROPUESTA:** Subir el precio del plan Pro.').propuestas).toEqual(['Subir el precio del plan Pro.']);
    expect(extraerPropuestas('Texto.\n**Propuesta**: subir el precio').propuestas).toEqual(['subir el precio']);
    expect(extraerPropuestas('Texto.\n  propuesta :  revisar costos  ').propuestas).toEqual(['revisar costos']);
  });

  it('varias propuestas en orden; sin la línea no hay propuesta', () => {
    expect(extraerPropuestas('A.\nPROPUESTA: Uno.\nPROPUESTA: Dos.').propuestas).toEqual(['Uno.', 'Dos.']);
    expect(extraerPropuestas('Hola Johan, todo va bien.')).toEqual({ cuerpo: 'Hola Johan, todo va bien.', propuestas: [] });
  });

  it('mencionar una propuesta dentro de una frase no es una propuesta', () => {
    expect(extraerPropuestas('Mi propuesta: esperar una semana, pero lo decides tú.').propuestas).toEqual([]);
    expect(extraerPropuestas('La PROPUESTA: de Mariana ya está en la bandeja.').propuestas).toEqual([]);
  });

  it('una línea "PROPUESTA:" vacía no cuenta ni ensucia el cuerpo', () => {
    expect(extraerPropuestas('Texto.\nPROPUESTA:')).toEqual({ cuerpo: 'Texto.', propuestas: [] });
  });
});

describe('propuestas: la decisión de la bandeja', () => {
  const MARIANA = { id: 'mariana', nombre: 'Mariana', areaId: 'revops' as const };
  const ORIGEN = { tipo: 'conversacion' as const, id: 'c-1', personajeId: 'mariana' };
  const ids = () => { let n = 0; return () => `p${++n}`; };

  it('crea una decisión "propuesta" del área de quien la hizo, con su texto y el enlace al origen', () => {
    const [d] = decisionesDePropuestas(['Lanzar la campaña de Delta el 3 de noviembre.'], MARIANA, ORIGEN, 'el chat', [], AHORA, ids());
    expect(d).toEqual({
      id: 'p1', tipo: 'propuesta', estado: 'pendiente', prioridad: 'media', creada: AHORA, areaOrigenId: 'revops',
      titulo: 'Propuesta de Mariana: Lanzar la campaña de Delta el 3 de noviembre.',
      contexto: 'Mariana lo propuso en el chat. Necesita tu aprobación.',
      opciones: [
        { id: 'aprobar', texto: 'Aprobar', accion: 'aprobar_propuesta' },
        { id: 'rechazar', texto: 'Rechazar', accion: 'rechazar_propuesta' },
        { id: 'crear_peticion', texto: 'Pedir a la oficina', accion: 'crear_peticion' },
      ],
      propuesta: { clave: clavePropuesta('mariana', 'Lanzar la campaña de Delta el 3 de noviembre.'), autorId: 'mariana', texto: 'Lanzar la campaña de Delta el 3 de noviembre.' },
      origen: ORIGEN,
    } satisfies Decision);
  });

  it('una misma propuesta no se duplica: ni si se repite en el mensaje ni si ya está en la bandeja (pendiente o archivada)', () => {
    const [d] = decisionesDePropuestas(['Subir el precio del plan Pro.'], MARIANA, ORIGEN, 'el chat', [], AHORA, ids());
    expect(decisionesDePropuestas(['Subir el precio del plan Pro.', 'subir el precio del plan pro'], MARIANA, ORIGEN, 'el chat', [], AHORA, ids())).toHaveLength(1);
    expect(decisionesDePropuestas(['¡Subir el precio del Plan Pro!'], MARIANA, ORIGEN, 'el chat', [d], AHORA, ids())).toEqual([]);
    expect(decisionesDePropuestas(['Subir el precio del plan Pro.'], MARIANA, ORIGEN, 'el chat', [{ ...d, estado: 'archivada' }], AHORA, ids())).toEqual([]);
    // Otra persona que propone lo mismo sí crea la suya; una propuesta distinta, también.
    const LUISA = { id: 'luisa', nombre: 'Luisa', areaId: 'devsecops' as const };
    expect(decisionesDePropuestas(['Subir el precio del plan Pro.'], LUISA, ORIGEN, 'el chat', [d], AHORA, ids())).toHaveLength(1);
    expect(decisionesDePropuestas(['Bajar el precio del plan Básico.'], MARIANA, ORIGEN, 'el chat', [d], AHORA, ids())).toHaveLength(1);
  });

  it('un título largo se recorta; el texto completo queda en la propuesta', () => {
    const larga = 'Hacer '.repeat(40) + 'algo.';
    const [d] = decisionesDePropuestas([larga], MARIANA, { tipo: 'junta', id: 'j-1', personajeId: 'mariana' }, 'la junta «Delta»', [], AHORA, ids());
    expect(d.titulo.length).toBeLessThanOrEqual(120);
    expect(d.titulo.endsWith('…')).toBe(true);
    expect(d.propuesta!.texto).toBe(larga);
    expect(d.contexto).toBe('Mariana lo propuso en la junta «Delta». Necesita tu aprobación.');
  });
});
