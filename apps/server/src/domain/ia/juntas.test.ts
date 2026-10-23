import { describe, expect, it } from 'vitest';
import type { Junta, Mensaje } from '@jt/shared';
import { AHORA } from '../../../test/datos';
import { armarResumenJunta, historialJuntas, memoriasDeJunta, pedidoResumenJunta, type ParticipanteJunta } from './juntas';

const PARTICIPANTES: ParticipanteJunta[] = [
  { id: 'mariana', nombre: 'Mariana', cargo: 'Coordinadora de RevOps', areaId: 'revops' },
  { id: 'luisa', nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' },
  { id: 'brayan', nombre: 'Brayan', cargo: 'Coordinador de Calidad', areaId: 'qa' },
];
const msj = (autorId: string, texto: string, fecha = '2026-10-20T10:05'): Mensaje =>
  ({ rol: autorId === 'johan' ? 'gerente' : 'coordinador', autorId, texto, fecha });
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
