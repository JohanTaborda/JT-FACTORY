import { describe, expect, it } from 'vitest';
import type { Mensaje } from '@jt/shared';
import { extraerMarcas, mencionesDe, preguntasDeJunta, turnosDe } from '@jt/shared';

const PARTICIPANTES = [
  { id: 'asley', nombre: 'Asley' },
  { id: 'luisa', nombre: 'Luisa' },
  { id: 'juan', nombre: 'Juan' },
  { id: 'juan-jose', nombre: 'Juan José' },
  { id: 'maria-elena', nombre: 'María Elena' },
];

describe('menciones en la junta: a quién le toca responder', () => {
  it('"@Nombre" menciona a un participante; varios, en el orden en que aparecen y sin repetir', () => {
    expect(mencionesDe('@Asley ¿cuánto tarda?', PARTICIPANTES)).toEqual(['asley']);
    expect(mencionesDe('@Luisa y @Asley, ¿lo ven posible? @luisa primero.', PARTICIPANTES)).toEqual(['luisa', 'asley']);
  });

  it('nombres con espacio y tildes; gana el nombre más largo', () => {
    expect(mencionesDe('@Juan José ¿cuántos clientes?', PARTICIPANTES)).toEqual(['juan-jose']);
    expect(mencionesDe('@Juan, revisa esto', PARTICIPANTES)).toEqual(['juan']);
    expect(mencionesDe('@maria elena ¿es legal?', PARTICIPANTES)).toEqual(['maria-elena']);
  });

  it('solo participantes de la junta; un correo o una palabra pegada no es mención', () => {
    expect(mencionesDe('@Mariana ¿qué opinas?', PARTICIPANTES)).toEqual([]);
    expect(mencionesDe('Escribe a johan@asley.com', PARTICIPANTES)).toEqual([]);
    expect(mencionesDe('@Asleyy', PARTICIPANTES)).toEqual([]);
    expect(mencionesDe('Sin mención', PARTICIPANTES)).toEqual([]);
  });

  it('con mención responden solo los mencionados, en su orden; sin mención, todos', () => {
    const ids = ['asley', 'luisa', 'juan'];
    expect(turnosDe(ids)).toEqual(ids);
    expect(turnosDe(ids, [])).toEqual(ids);
    expect(turnosDe(ids, ['juan', 'asley'])).toEqual(['juan', 'asley']);
    expect(turnosDe(ids, ['mariana', 'luisa'])).toEqual(['luisa']);       // alguien de fuera no responde
  });
});

describe('preguntas para Johan', () => {
  it('se marcan con una línea "PREGUNTA PARA JOHAN:" y no son propuestas', () => {
    expect(extraerMarcas('Necesito tu visto bueno.\nPREGUNTA PARA JOHAN: ¿Usamos el presupuesto de marketing?')).toEqual({
      cuerpo: 'Necesito tu visto bueno.', propuestas: [], preguntas: ['¿Usamos el presupuesto de marketing?'],
    });
    expect(extraerMarcas('Ok.\n**Pregunta para Johan:** ¿lanzamos el lunes?\nPROPUESTA: Lanzar el lunes.')).toEqual({
      cuerpo: 'Ok.', propuestas: ['Lanzar el lunes.'], preguntas: ['¿lanzamos el lunes?'],
    });
    expect(extraerMarcas('Tengo una pregunta para Johan: ¿sí?').preguntas).toEqual([]);   // dentro de una frase, no
  });

  const m = (autorId: string, texto: string, extra: Partial<Mensaje> = {}): Mensaje =>
    ({ rol: autorId === 'johan' ? 'gerente' : 'coordinador', autorId, texto, fecha: '2026-10-23T10:00', ...extra });

  it('queda respondida si Johan la responde con el botón (respondeA)', () => {
    const ms = [m('johan', 'Hola'), m('luisa', 'Va.\nPREGUNTA PARA JOHAN: ¿Despliego el lunes?'), m('asley', 'Listo.'), m('johan', 'Sí, el lunes.', { respondeA: 1 })];
    expect(preguntasDeJunta(ms)).toEqual([{ indice: 1, autorId: 'luisa', texto: '¿Despliego el lunes?', respondida: true }]);
  });

  it('queda respondida si el siguiente mensaje de Johan menciona a quien la hizo', () => {
    const ms = [m('luisa', 'PREGUNTA PARA JOHAN: ¿Despliego el lunes?'), m('johan', '@Luisa sí', { menciones: ['luisa'] })];
    expect(preguntasDeJunta(ms)[0].respondida).toBe(true);
  });

  it('sigue pendiente si Johan menciona a otro, si la mención llega después de otro mensaje suyo o si no la responde', () => {
    const p = m('luisa', 'PREGUNTA PARA JOHAN: ¿Despliego el lunes?');
    expect(preguntasDeJunta([p, m('johan', '@Asley ¿y tú?', { menciones: ['asley'] })])[0].respondida).toBe(false);
    expect(preguntasDeJunta([p, m('johan', 'Otra cosa'), m('johan', '@Luisa sí', { menciones: ['luisa'] })])[0].respondida).toBe(false);
    expect(preguntasDeJunta([p])[0].respondida).toBe(false);
    expect(preguntasDeJunta([p, m('johan', 'Sí', { respondeA: 5 })])[0].respondida).toBe(false);      // responde otra
  });

  it('varias preguntas en la ronda: una mención a los dos responde ambas; Johan no hace preguntas para sí', () => {
    const ms = [
      m('luisa', 'PREGUNTA PARA JOHAN: ¿Lunes?'), m('asley', 'PREGUNTA PARA JOHAN: ¿Con pagos?'),
      m('johan', '@Luisa @Asley sí a ambas', { menciones: ['luisa', 'asley'] }),
      m('johan', 'PREGUNTA PARA JOHAN: esto no cuenta'),
    ];
    expect(preguntasDeJunta(ms).map((x) => [x.autorId, x.respondida])).toEqual([['luisa', true], ['asley', true]]);
  });
});
