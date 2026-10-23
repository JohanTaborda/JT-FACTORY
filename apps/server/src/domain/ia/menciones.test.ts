import { describe, expect, it } from 'vitest';
import type { Mensaje } from '@jt/shared';
import { extraerMarcas, mencionesDe, preguntaParecida, preguntasDeJunta, temaReservado, turnosDe } from '@jt/shared';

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
      cuerpo: 'Necesito tu visto bueno.', propuestas: [], preguntas: ['¿Usamos el presupuesto de marketing?'], supuestos: [],
    });
    expect(extraerMarcas('Ok.\n**Pregunta para Johan:** ¿lanzamos el lunes?\nPROPUESTA: Lanzar el lunes.')).toEqual({
      cuerpo: 'Ok.', propuestas: ['Lanzar el lunes.'], preguntas: ['¿lanzamos el lunes?'], supuestos: [],
    });
    expect(extraerMarcas('Tengo una pregunta para Johan: ¿sí?').preguntas).toEqual([]);   // dentro de una frase, no
  });

  const m = (autorId: string, texto: string, extra: Partial<Mensaje> = {}): Mensaje =>
    ({ rol: autorId === 'johan' ? 'gerente' : 'coordinador', autorId, texto, fecha: '2026-10-23T10:00', ...extra });

  it('queda respondida si Johan la responde con el botón (respondeA)', () => {
    const ms = [m('johan', 'Hola'), m('luisa', 'Va.\nPREGUNTA PARA JOHAN: ¿Despliego el lunes?'), m('asley', 'Listo.'), m('johan', 'Sí, el lunes.', { respondeA: 1 })];
    expect(preguntasDeJunta(ms)).toEqual([{ indice: 1, autorId: 'luisa', texto: '¿Despliego el lunes?', respondida: true, estado: 'respondida' }]);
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

describe('supuestos', () => {
  it('"SUPUESTO: …" se separa del texto, como las propuestas', () => {
    expect(extraerMarcas('Sigo con esto.\nSUPUESTO: piloto con 20 clientes y tope de 500 USD.\nPROPUESTA: Lanzar el piloto.')).toEqual({
      cuerpo: 'Sigo con esto.', propuestas: ['Lanzar el piloto.'], preguntas: [], supuestos: ['piloto con 20 clientes y tope de 500 USD.'],
    });
    expect(extraerMarcas('**Supuesto:** ventana el lunes').supuestos).toEqual(['ventana el lunes']);
    expect(extraerMarcas('Mi supuesto: que sí.').supuestos).toEqual([]);
  });
});

describe('preguntas para Johan: tope de 2 abiertas, una por intervención y sin repetidas', () => {
  const m = (autorId: string, texto: string, extra: Partial<Mensaje> = {}): Mensaje =>
    ({ rol: autorId === 'johan' ? 'gerente' : 'coordinador', autorId, texto, fecha: '2026-10-23T10:00', ...extra });
  const q = (autorId: string, pregunta: string) => m(autorId, `Texto.\nPREGUNTA PARA JOHAN: ${pregunta}`);
  const estados = (ms: Mensaje[]) => preguntasDeJunta(ms).map((x) => [x.autorId, x.estado, x.motivo ?? null]);

  it('parecidas: comparten las palabras que importan, sin mayúsculas, tildes ni signos', () => {
    expect(preguntaParecida('¿Cuál es el presupuesto máximo para la campaña?', '¿Qué presupuesto máximo tenemos para la campaña piloto?')).toBe(true);
    expect(preguntaParecida('¿Aprobamos la ventana del lunes?', '¿Cuál es el presupuesto de la campaña?')).toBe(false);
    expect(preguntaParecida('¿Usamos clientes reales en el piloto?', '¿Cuántos clientes entran al piloto?', 0.5)).toBe(true);
    expect(preguntaParecida('¿Usamos clientes reales en el piloto?', '¿Cuántos clientes entran al piloto?')).toBe(false);
  });

  it('como máximo 2 abiertas a la vez: la tercera no cuenta como pregunta', () => {
    const ms = [m('johan', 'Arranquemos'), q('mariana', '¿Cuál es el presupuesto de la campaña?'), q('luisa', '¿Aprobamos la ventana del lunes?'), q('brayan', '¿Probamos con tarjetas reales?')];
    expect(estados(ms)).toEqual([['mariana', 'abierta', null], ['luisa', 'abierta', null], ['brayan', 'descartada', 'tope']]);
  });

  it('cuando Johan responde una, vuelve a haber lugar', () => {
    const ms = [
      q('mariana', '¿Cuál es el presupuesto de la campaña?'), q('luisa', '¿Aprobamos la ventana del lunes?'),
      m('johan', '@Mariana 500 USD', { menciones: ['mariana'] }),
      q('brayan', '¿Probamos con tarjetas reales?'),
    ];
    expect(estados(ms)).toEqual([['mariana', 'respondida', null], ['luisa', 'abierta', null], ['brayan', 'abierta', null]]);
  });

  it('una pregunta parecida a una abierta se descarta (Mariana y Emanuel preguntaban casi lo mismo)', () => {
    const ms = [q('mariana', '¿Cuál es el presupuesto máximo para la campaña?'), q('emanuel', '¿Qué presupuesto máximo tenemos para la campaña piloto?')];
    expect(estados(ms)).toEqual([['mariana', 'abierta', null], ['emanuel', 'descartada', 'repetida']]);
  });

  it('una sola pregunta por intervención', () => {
    const ms = [m('luisa', 'Dos cosas.\nPREGUNTA PARA JOHAN: ¿Aprobamos la ventana del lunes?\nPREGUNTA PARA JOHAN: ¿Usamos el servidor nuevo?')];
    expect(estados(ms)).toEqual([['luisa', 'abierta', null], ['luisa', 'descartada', 'una_por_intervencion']]);
  });
});

describe('decisiones reservadas a Johan', () => {
  const m = (autorId: string, texto: string): Mensaje => ({ rol: autorId === 'johan' ? 'gerente' : 'coordinador', autorId, texto, fecha: '2026-10-23T10:00' });
  const q = (autorId: string, pregunta: string) => m(autorId, `Texto.\nPREGUNTA PARA JOHAN: ${pregunta}`);

  it('reconoce lo que solo Johan decide: montos y presupuesto, gastos, fechas con clientes, alcance y quiénes participan', () => {
    for (const t of [
      '¿Cuál es el presupuesto máximo del piloto?', '¿Cuánto podemos gastar en anuncios?', '¿Qué monto apruebas?',
      '¿Qué fecha le comprometemos al cliente?', '¿El alcance incluye la app móvil?', '¿Qué clientes entran al piloto?',
      '¿Quiénes participan en el piloto?', '¿Cuántos USD le asignamos?', '¿Qué costo tiene el piloto?', '¿Cuáles son los costos?',
      '¿Qué precio le ponemos?', 'Los precios del plan Pro',
    ]) expect(temaReservado(t), t).toBe(true);
    for (const t of ['¿Aprobamos la ventana del lunes?', '¿Usamos Docker en el servidor?', '¿Probamos con tarjetas reales?']) expect(temaReservado(t), t).toBe(false);
  });

  it('una pregunta reservada tiene prioridad: no la frena el tope de 2 abiertas', () => {
    const ms = [q('mariana', '¿Usamos tarjetas reales?'), q('luisa', '¿Aprobamos la ventana del lunes?'), q('brayan', '¿Cuál es el presupuesto máximo del piloto?')];
    expect(preguntasDeJunta(ms).map((x) => [x.autorId, x.estado, x.reservada ?? false])).toEqual([
      ['mariana', 'abierta', false], ['luisa', 'abierta', false], ['brayan', 'abierta', true],
    ]);
  });

  it('el tope sigue valiendo entre las reservadas: como máximo 2 reservadas abiertas a la vez', () => {
    const ms = [q('mariana', '¿Cuál es el presupuesto del piloto?'), q('luisa', '¿Qué clientes entran al piloto?'), q('brayan', '¿Qué fecha le comprometemos al cliente?')];
    expect(preguntasDeJunta(ms).map((x) => [x.autorId, x.estado, x.motivo ?? null])).toEqual([
      ['mariana', 'abierta', null], ['luisa', 'abierta', null], ['brayan', 'descartada', 'tope'],
    ]);
  });
});
