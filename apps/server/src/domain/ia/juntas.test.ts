import { describe, expect, it } from 'vitest';
import type { Junta, Mensaje } from '@jt/shared';
import { AHORA } from '../../../test/datos';
import { historialJunta } from './juntas';
import { estimarTokens } from './prompt';
import { armarResumenJunta, consolidarJunta, contextoPreguntasJunta, decisionDeJunta, historialJuntas, hitoJunta, memoriasDeJunta, pedidoResumenJunta, propuestasDeJunta, supuestosDeJunta, type ParticipanteJunta } from './juntas';

const PARTICIPANTES: ParticipanteJunta[] = [
  { id: 'mariana', nombre: 'Mariana', cargo: 'Coordinadora de RevOps', areaId: 'revops' },
  { id: 'luisa', nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' },
  { id: 'brayan', nombre: 'Brayan', cargo: 'Coordinador de Calidad', areaId: 'qa' },
];
const msj = (autorId: string, texto: string, extra: Partial<Mensaje> = {}): Mensaje =>
  ({ rol: autorId === 'johan' ? 'gerente' : 'coordinador', autorId, texto, fecha: '2026-10-20T10:05', ...extra });
const junta = (cambios: Partial<Junta> = {}): Junta => ({
  id: 'j-1', participantes: ['mariana', 'luisa', 'brayan'], estado: 'terminada', tema: 'Lanzamiento de Delta',
  mensajes: [msj('johan', '¿Lanzamos el viernes?'), msj('mariana', 'Sí, la campaña está lista.'), msj('luisa', 'El pipeline está en verde.'), msj('brayan', 'Faltan pruebas de pago.')],
  inicio: '2026-10-20T10:00', fin: '2026-10-20T10:42', ...cambios,
});

describe('resumen de una junta', () => {
  it('el pedido a Haiku trae el tema, los participantes con su área y la conversación completa', () => {
    const p = pedidoResumenJunta(junta(), PARTICIPANTES, 10_000);
    expect(p).toContain('Tema: Lanzamiento de Delta.');
    expect(p).toContain('- Mariana, Coordinadora de RevOps (área revops)');
    expect(p).toContain('- Brayan, Coordinador de Calidad (área qa)');
    expect(p).toContain('Johan: ¿Lanzamos el viernes?\nMariana: Sí, la campaña está lista.\nLuisa: El pipeline está en verde.\nBrayan: Faltan pruebas de pago.');
    expect(p).toContain('"aportes"');
    expect(pedidoResumenJunta(junta({ tema: undefined }), PARTICIPANTES, 10_000)).toContain('Tema: sin tema definido');
  });

  it('si la conversación no cabe, quedan los mensajes más recientes y se avisa cuántos se omitieron', () => {
    const largos = Array.from({ length: 30 }, (_, i) => msj(i % 2 ? 'mariana' : 'johan', `mensaje ${i} ${'x'.repeat(80)}`));
    const p = pedidoResumenJunta(junta({ mensajes: largos }), PARTICIPANTES, 1000);
    expect(p).toContain('mensaje 29');
    expect(p).not.toContain('mensaje 0 ');
    expect(p).toMatch(/se omiten los primeros \d+ mensajes/);
  });

  it('arma el resumen: participantes de la junta (no de la IA), aportes solo de sus áreas y en su orden, sin repetir', () => {
    const r = armarResumenJunta({
      tema: 'Fecha de lanzamiento',
      aportes: [
        { areaId: 'qa', aporte: 'Pide pruebas de pago antes de lanzar.' },
        { areaId: 'revops', aporte: 'La campaña está lista.' },
        { areaId: 'desarrollo', aporte: 'Inventado: no estuvo.' },
        { areaId: 'qa', aporte: 'Repetido.' },
      ],
      acuerdos: ['Lanzar el lunes'], pendientes: ['Aprobar el presupuesto de la campaña'],
    }, junta(), PARTICIPANTES, AHORA);
    expect(r).toEqual({
      tema: 'Lanzamiento de Delta',
      participantes: [
        { id: 'mariana', nombre: 'Mariana', areaId: 'revops' },
        { id: 'luisa', nombre: 'Luisa', areaId: 'devsecops' },
        { id: 'brayan', nombre: 'Brayan', areaId: 'qa' },
      ],
      aportes: [{ areaId: 'revops', aporte: 'La campaña está lista.' }, { areaId: 'qa', aporte: 'Pide pruebas de pago antes de lanzar.' }],
      acuerdos: ['Lanzar el lunes'], pendientes: ['Aprobar el presupuesto de la campaña'], generado: AHORA,
    });
    // Sin tema puesto por Johan, vale el que propone el resumen.
    expect(armarResumenJunta({ tema: 'Fecha de lanzamiento', aportes: [{ areaId: 'qa', aporte: 'x' }], acuerdos: [], pendientes: [] }, junta({ tema: undefined }), PARTICIPANTES, AHORA).tema)
      .toBe('Fecha de lanzamiento');
  });

  it('queda como memoria de cada participante: tema, acuerdos y pendientes', () => {
    const r = armarResumenJunta({ tema: 'x', aportes: [{ areaId: 'qa', aporte: 'y' }], acuerdos: ['Lanzar el lunes'], pendientes: ['Aprobar el presupuesto'] }, junta(), PARTICIPANTES, AHORA);
    const ids = ['m-1', 'm-2', 'm-3'];
    const ms = memoriasDeJunta(junta(), r, AHORA, () => ids.shift()!);
    expect(ms.map((m) => m.coordinadorId)).toEqual(['mariana', 'luisa', 'brayan']);
    expect(ms[0]).toEqual({
      id: 'm-1', coordinadorId: 'mariana', tipo: 'resumen', importancia: 3, fecha: AHORA, origenId: 'j-1',
      contenido: 'Junta del 20 oct sobre «Lanzamiento de Delta». Acuerdos: Lanzar el lunes. Pendientes: Aprobar el presupuesto.',
    });
    const sinNada = memoriasDeJunta(junta(), { ...r, acuerdos: [], pendientes: [] }, AHORA, () => 'm');
    expect(sinNada[0].contenido).toBe('Junta del 20 oct sobre «Lanzamiento de Delta». Acuerdos: ninguno. Pendientes: ninguno.');
  });
});

describe('historial de juntas', () => {
  it('solo las terminadas, de la más reciente a la más antigua, con su duración y sin la conversación', () => {
    const h = historialJuntas([
      junta({ id: 'j-vieja', inicio: '2026-10-18T09:00', fin: '2026-10-18T09:30', resumenEstado: 'listo' }),
      junta({ id: 'j-activa', estado: 'en_curso', inicio: '2026-10-20T11:00', fin: undefined }),
      junta({ id: 'j-nueva', tema: undefined, participantes: ['luisa'], inicio: '2026-10-20T08:00', fin: '2026-10-20T09:15', resumenEstado: 'generando' }),
    ]);
    expect(h).toEqual([
      { id: 'j-nueva', inicio: '2026-10-20T08:00', fin: '2026-10-20T09:15', duracionMin: 75, participantes: ['luisa'], resumenEstado: 'generando' },
      { id: 'j-vieja', tema: 'Lanzamiento de Delta', inicio: '2026-10-18T09:00', fin: '2026-10-18T09:30', duracionMin: 30, participantes: ['mariana', 'luisa', 'brayan'], resumenEstado: 'listo' },
    ]);
  });
});

describe('al terminar: propuestas y preguntas de la junta en una sola tarjeta', () => {
  const PROPUESTAS = [
    msj('johan', '¿Lanzamos el viernes?'),
    msj('mariana', 'La campaña está lista.\nPROPUESTA: Lanzar la campaña el viernes con descuento.'),
    msj('luisa', 'Prefiero el lunes.\nPROPUESTA: Lanzar el lunes temprano.\nPREGUNTA PARA JOHAN: ¿Aprobamos la ventana del lunes?'),
    msj('brayan', 'De acuerdo con el lunes.\nPROPUESTA: Lanzar el lunes, con las pruebas de pago completas.'),
  ];
  const ids = () => { let n = 0; return () => `i${++n}`; };

  it('saca las propuestas de los participantes, una vez cada una', () => {
    expect(propuestasDeJunta(junta({ mensajes: [...PROPUESTAS, msj('luisa', 'Repito.\nPROPUESTA: lanzar el LUNES temprano')] }))).toEqual([
      { autorId: 'mariana', texto: 'Lanzar la campaña el viernes con descuento.' },
      { autorId: 'luisa', texto: 'Lanzar el lunes temprano.' },
      { autorId: 'brayan', texto: 'Lanzar el lunes, con las pruebas de pago completas.' },
    ]);
  });

  it('con la fusión de Haiku: las parecidas quedan en una, con quién aportó cada matiz', () => {
    const c = consolidarJunta(junta({ mensajes: PROPUESTAS }), [
      { texto: 'Lanzar la campaña el viernes con descuento.', autores: ['mariana'], matices: [] },
      { texto: 'Lanzar el lunes temprano con las pruebas de pago completas.', autores: ['luisa', 'brayan', 'asley'], matices: [
        { personajeId: 'luisa', matiz: 'ventana del lunes temprano' }, { personajeId: 'brayan', matiz: 'pruebas de pago completas' }, { personajeId: 'asley', matiz: 'inventado' },
      ] },
    ], ids());
    expect(c.items).toEqual([
      { id: 'i1', texto: 'Lanzar la campaña el viernes con descuento.', autores: ['mariana'], matices: [], estado: 'pendiente' },
      { id: 'i2', texto: 'Lanzar el lunes temprano con las pruebas de pago completas.', autores: ['luisa', 'brayan'], estado: 'pendiente',
        matices: [{ personajeId: 'luisa', matiz: 'ventana del lunes temprano' }, { personajeId: 'brayan', matiz: 'pruebas de pago completas' }] },
    ]);
  });

  it('sin fusión (o si la fusión deja fuera a alguien que propuso), una por propuesta, tal cual', () => {
    const tal = consolidarJunta(junta({ mensajes: PROPUESTAS }), null, ids());
    expect(tal.items.map((i) => [i.autores, i.texto])).toEqual([
      [['mariana'], 'Lanzar la campaña el viernes con descuento.'], [['luisa'], 'Lanzar el lunes temprano.'], [['brayan'], 'Lanzar el lunes, con las pruebas de pago completas.'],
    ]);
    const incompleta = consolidarJunta(junta({ mensajes: PROPUESTAS }), [{ texto: 'Lanzar el lunes.', autores: ['luisa', 'brayan'], matices: [] }], ids());
    expect(incompleta.items).toHaveLength(3);
  });

  it('las preguntas para Johan sin responder quedan como pendientes; las respondidas no', () => {
    expect(consolidarJunta(junta({ mensajes: PROPUESTAS }), null, ids()).preguntas).toEqual([{ indice: 2, autorId: 'luisa', autores: ['luisa'], texto: '¿Aprobamos la ventana del lunes?' }]);
    const respondida = [...PROPUESTAS, msj('johan', 'Sí, aprobada.', { respondeA: 2 })];
    expect(consolidarJunta(junta({ mensajes: respondida }), null, ids()).preguntas).toEqual([]);
  });

  it('una sola decisión "Propuestas de la junta «tema»", de Gerencia, con botones por propuesta y "Archivar todas"', () => {
    const j = junta({ mensajes: PROPUESTAS });
    const c = consolidarJunta(j, null, ids());
    const d = decisionDeJunta(j, c, 'd-j', AHORA)!;
    expect(d).toMatchObject({
      id: 'd-j', tipo: 'propuesta', estado: 'pendiente', prioridad: 'media', areaOrigenId: 'gerencia', creada: AHORA,
      titulo: 'Propuestas de la junta «Lanzamiento de Delta»', contexto: '3 propuestas y 1 pregunta pendiente de tu respuesta.',
      origen: { tipo: 'junta', id: 'j-1' }, items: c.items, preguntas: c.preguntas,
    });
    expect(d.opciones).toEqual([
      { id: 'archivar', texto: 'Archivar todas', accion: 'archivar' },
      ...c.items.flatMap((i) => [
        { id: `item:${i.id}:aprobar`, texto: 'Aprobar', accion: 'aprobar_propuesta' },
        { id: `item:${i.id}:rechazar`, texto: 'Rechazar', accion: 'rechazar_propuesta' },
        { id: `item:${i.id}:peticion`, texto: 'Pedir a la oficina', accion: 'crear_peticion' },
      ]),
    ]);
  });

  it('sin propuestas ni preguntas pendientes no hay tarjeta', () => {
    const j = junta();
    expect(decisionDeJunta(j, consolidarJunta(j, null, ids()), 'd', AHORA)).toBeNull();
    const soloPregunta = junta({ mensajes: [msj('luisa', 'PREGUNTA PARA JOHAN: ¿Sí?')] });
    expect(decisionDeJunta(soloPregunta, consolidarJunta(soloPregunta, null, ids()), 'd', AHORA)!.contexto).toBe('1 pregunta pendiente de tu respuesta.');
  });

  it('un solo hito de Actividad al terminar', () => {
    const j = junta({ mensajes: PROPUESTAS });
    expect(hitoJunta(j, consolidarJunta(j, null, ids()))).toBe('Junta terminada «Lanzamiento de Delta»: 3 propuestas y 1 pregunta pendiente.');
    expect(hitoJunta(junta(), { items: [], preguntas: [] })).toBe('Junta terminada «Lanzamiento de Delta»: sin propuestas ni preguntas pendientes.');
    expect(hitoJunta(junta({ tema: undefined }), { items: [{ id: 'x', texto: 't', autores: ['luisa'], matices: [], estado: 'pendiente' }], preguntas: [] }))
      .toBe('Junta terminada: 1 propuesta.');
  });

  it('el pedido del resumen trae las propuestas para fusionarlas', () => {
    const p = pedidoResumenJunta(junta({ mensajes: PROPUESTAS }), PARTICIPANTES, 10_000);
    expect(p).toContain('<propuestas>\n- mariana: Lanzar la campaña el viernes con descuento.\n- luisa: Lanzar el lunes temprano.');
    expect(p).toContain('"propuestas"');
    expect(pedidoResumenJunta(junta(), PARTICIPANTES, 10_000)).not.toContain('<propuestas>');
  });
});

describe('supuestos y preguntas de la junta', () => {
  const ids = () => { let n = 0; return () => `i${++n}`; };
  const nombre = (id: string) => ({ mariana: 'Mariana', luisa: 'Luisa', brayan: 'Brayan', emanuel: 'Emanuel' } as Record<string, string>)[id] ?? id;

  it('los supuestos de los participantes, una vez cada uno', () => {
    const j = junta({ mensajes: [
      msj('mariana', 'Va.\nSUPUESTO: piloto con 20 clientes.'), msj('luisa', 'Ok.\nSUPUESTO: ventana el lunes temprano.'),
      msj('mariana', 'Repito.\nSUPUESTO: Piloto con 20 clientes'), msj('johan', 'SUPUESTO: no cuenta'),
    ] });
    expect(supuestosDeJunta(j)).toEqual([{ autorId: 'mariana', texto: 'piloto con 20 clientes.' }, { autorId: 'luisa', texto: 'ventana el lunes temprano.' }]);
  });

  it('al terminar, las preguntas pendientes parecidas se fusionan en una, con todos sus autores', () => {
    // Lo bastante distintas para no descartarse al llegar, pero sobre lo mismo: al final van juntas.
    const j = junta({ mensajes: [
      msj('mariana', 'PREGUNTA PARA JOHAN: ¿Usamos clientes reales en el piloto?'),
      msj('brayan', 'PREGUNTA PARA JOHAN: ¿Cuántos clientes entran al piloto?'),
    ] });
    expect(consolidarJunta(j, null, ids()).preguntas).toEqual([
      { indice: 0, autorId: 'mariana', autores: ['mariana', 'brayan'], texto: '¿Usamos clientes reales en el piloto?' },
    ]);
  });

  it('la tarjeta muestra los supuestos usados', () => {
    const j = junta({ mensajes: [msj('mariana', 'Va.\nSUPUESTO: piloto con 20 clientes.\nPROPUESTA: Lanzar el piloto.')] });
    const c = consolidarJunta(j, null, ids());
    expect(c.supuestos).toEqual([{ autorId: 'mariana', texto: 'piloto con 20 clientes.' }]);
    expect(decisionDeJunta(j, c, 'd', AHORA)!.supuestos).toEqual(c.supuestos);
    // Solo supuestos, sin propuestas ni preguntas: no hay tarjeta (van al resumen).
    const solo = junta({ mensajes: [msj('mariana', 'SUPUESTO: piloto con 20 clientes.')] });
    expect(decisionDeJunta(solo, consolidarJunta(solo, null, ids()), 'd', AHORA)).toBeNull();
  });

  it('el resumen guarda los supuestos', () => {
    const j = junta({ mensajes: [msj('luisa', 'SUPUESTO: ventana el lunes temprano.')] });
    expect(armarResumenJunta({ tema: 'x', aportes: [{ areaId: 'devsecops', aporte: 'y' }], acuerdos: [], pendientes: [] }, j, PARTICIPANTES, AHORA).supuestos)
      .toEqual([{ autorId: 'luisa', texto: 'ventana el lunes temprano.' }]);
  });

  it('cada participante recibe las preguntas abiertas y respondidas y los supuestos; con 2 abiertas, que siga con un supuesto', () => {
    const ms = [
      msj('mariana', 'PREGUNTA PARA JOHAN: ¿Cuál es el presupuesto de la campaña?\nSUPUESTO: piloto con 20 clientes.'),
      msj('luisa', 'PREGUNTA PARA JOHAN: ¿Aprobamos la ventana del lunes?'),
      msj('johan', '@Mariana 500 USD como máximo.', { menciones: ['mariana'] }),
    ];
    const c = contextoPreguntasJunta(ms, nombre, 'brayan');
    expect(c).toContain('Abiertas (1 de 2):\n- Luisa: ¿Aprobamos la ventana del lunes?');
    expect(c).toContain('Respondidas:\n- Mariana: ¿Cuál es el presupuesto de la campaña? → Johan: @Mariana 500 USD como máximo.');
    expect(c).toContain('<supuestos>\n- Mariana: piloto con 20 clientes.');
    expect(c).toContain('No repitas ni reformules');
    expect(c).not.toContain('Ya hay 2 preguntas abiertas');

    const llenas = [...ms.slice(0, 2)];
    expect(contextoPreguntasJunta(llenas, nombre, 'brayan')).toContain('Ya hay 2 preguntas abiertas: no hagas preguntas para Johan; si te falta un dato, sigue con un SUPUESTO.');
    // A quien Johan acaba de responder: que conteste sin abrir otra pregunta.
    expect(contextoPreguntasJunta(ms, nombre, 'mariana')).toContain('Johan respondió tu pregunta: contesta sin abrir otra, salvo que su respuesta cree un bloqueo nuevo.');
    expect(contextoPreguntasJunta([msj('johan', 'Hola')], nombre, 'brayan')).toBe('');
  });
});

describe('fusión más fuerte y supuestos en una línea', () => {
  const ids = () => { let n = 0; return () => `i${++n}`; };

  it('el pedido de la fusión explica cuándo juntar (condición o parte del mismo objetivo) y cuándo no, con un ejemplo de cada caso', () => {
    const j = junta({ mensajes: [msj('luisa', 'PROPUESTA: Piloto condicionado a fusionar el PR de pagos.'), msj('brayan', 'PROPUESTA: Condiciones de salida del piloto: cero errores de pago.')] });
    const p = pedidoResumenJunta(j, PARTICIPANTES, 10_000);
    expect(p).toContain('mismo objetivo');
    expect(p).toContain('condición o parte de la otra');
    expect(p).toContain('Ejemplo de fusión');
    expect(p).toContain('Ejemplo de propuestas separadas');
  });

  it('pide los supuestos resumidos en una línea cada uno', () => {
    const j = junta({ mensajes: [msj('mariana', 'SUPUESTO: piloto con 20 clientes, con un tope de gasto de 500 USD que revisamos al mes.')] });
    const p = pedidoResumenJunta(j, PARTICIPANTES, 10_000);
    expect(p).toContain('<supuestos>\n- mariana: piloto con 20 clientes');
    expect(p).toContain('"supuestos"');
    expect(p).toContain('una sola línea');
  });

  it('usa los supuestos resumidos por Haiku si cubren a todos los que supusieron; si no, los originales', () => {
    const j = junta({ mensajes: [msj('mariana', 'SUPUESTO: piloto con 20 clientes y tope de 500 USD al mes.'), msj('luisa', 'SUPUESTO: ventana el lunes temprano.')] });
    const resumidos = [{ autorId: 'mariana', texto: 'Piloto: 20 clientes, 500 USD/mes.' }, { autorId: 'luisa', texto: 'Ventana: lunes temprano.' }, { autorId: 'asley', texto: 'Inventado.' }];
    expect(consolidarJunta(j, null, ids(), resumidos).supuestos).toEqual(resumidos.slice(0, 2));
    expect(consolidarJunta(j, null, ids(), [resumidos[0]]).supuestos).toEqual([
      { autorId: 'mariana', texto: 'piloto con 20 clientes y tope de 500 USD al mes.' }, { autorId: 'luisa', texto: 'ventana el lunes temprano.' },
    ]);
    expect(consolidarJunta(j, null, ids(), null).supuestos).toHaveLength(2);
  });
});

describe('historial de un turno de junta: tope propio, sin IA', () => {
  const nombre = (id: string) => ({ johan: 'Johan', mariana: 'Mariana', luisa: 'Luisa', brayan: 'Brayan' } as Record<string, string>)[id] ?? id;
  const largo = (prefijo: string, frases: number) => Array.from({ length: frases }, (_, i) => `${prefijo} frase ${i + 1} con bastante detalle sobre el piloto y sus condiciones.`).join(' ');
  const rondas = (): Mensaje[] => [
    msj('johan', 'Primera pregunta de Johan. Con un detalle más.'),
    msj('mariana', 'M1 frase uno. M1 frase dos.\nPROPUESTA: Lanzar el piloto.'),
    msj('luisa', 'L1 uno. L1 dos.'),
    msj('johan', 'Segunda pregunta de Johan. Y su detalle.'),
    msj('mariana', 'M2 a. M2 b. M2 c.'),
  ];

  it('tu último mensaje y las respuestas de la ronda en curso, completos si caben; de las anteriores, la primera frase', () => {
    const h = historialJunta(rondas(), 'brayan', nombre, 1500);
    expect(h.split('\n')).toEqual([
      'Johan: Primera pregunta de Johan.',
      'Mariana: M1 frase uno.',
      'Luisa: L1 uno.',
      'Johan: Segunda pregunta de Johan. Y su detalle.',
      'Mariana: M2 a. M2 b. M2 c.',
    ]);
  });

  it('si la ronda en curso no cabe, sus respuestas van recortadas a 2 frases; lo anterior llena hasta el tope', () => {
    const ms = [
      msj('johan', 'Pregunta vieja. Detalle viejo.'),
      msj('luisa', largo('Vieja', 5)),
      msj('johan', 'Pregunta nueva. Detalle nuevo.'),
      msj('mariana', largo('Mariana', 40)),
      msj('luisa', largo('Luisa', 40)),
    ];
    const h = historialJunta(ms, 'brayan', nombre, 300);
    expect(estimarTokens(h)).toBeLessThanOrEqual(300);
    expect(h).toContain('Johan: Pregunta nueva. Detalle nuevo.');
    expect(h).toContain('Mariana: Mariana frase 1 con bastante detalle sobre el piloto y sus condiciones. Mariana frase 2');
    expect(h).not.toContain('Mariana frase 3');
    expect(h).not.toContain('Luisa frase 3');
  });

  it('lo que va dirigido a ese participante va completo: una mención o la respuesta a su pregunta', () => {
    const ms = [
      msj('brayan', 'Necesito saberlo.\nPREGUNTA PARA JOHAN: ¿Probamos con tarjetas reales?'),
      msj('johan', '@Brayan explícame el plan. Necesito los pasos.', { menciones: ['brayan'] }),
      msj('johan', 'Sí, con tarjetas reales. Pero solo cinco.', { respondeA: 0 }),
      msj('mariana', 'Ok. Sigo.'),
      msj('johan', 'Última pregunta. Detalle.'),
    ];
    const brayan = historialJunta(ms, 'brayan', nombre, 1500);
    expect(brayan).toContain('Johan: @Brayan explícame el plan. Necesito los pasos.');
    expect(brayan).toContain('Johan: Sí, con tarjetas reales. Pero solo cinco.');
    const luisa = historialJunta(ms, 'luisa', nombre, 1500);
    expect(luisa).toContain('Johan: @Brayan explícame el plan.');
    expect(luisa).not.toContain('Necesito los pasos');
  });

  it('las marcas (propuestas, supuestos, preguntas) no se repiten en el historial recortado: viajan en sus bloques', () => {
    const h = historialJunta(rondas(), 'brayan', nombre, 1500);
    expect(h).not.toContain('PROPUESTA:');
  });
});
