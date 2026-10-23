import { describe, expect, it } from 'vitest';
import type { Decision, Junta } from '@jt/shared';
import { esquemaOpinionFormal } from '@jt/shared';
import { AHORA, decision, prGuardado } from '../../../test/datos';
import { ideaDeTarjeta } from './opinion';

const NOMBRES: Record<string, string> = { mariana: 'Mariana', luisa: 'Luisa', brayan: 'Brayan' };
const nombreDe = (id: string) => NOMBRES[id] ?? id;

const tarjetaJunta = (cambios: Partial<Decision> = {}): Decision => decision({
  id: 'pj', tipo: 'propuesta', titulo: 'Propuestas de la junta «Piloto»', contexto: '2 propuestas y 1 pregunta pendiente de tu respuesta.',
  areaOrigenId: 'gerencia', prUrl: undefined, origen: { tipo: 'junta', id: 'j-1' },
  items: [
    { id: 'a', texto: 'Piloto con 20 clientes, condicionado a fusionar el PR de pagos.', autores: ['luisa', 'brayan'], estado: 'pendiente',
      matices: [{ personajeId: 'luisa', matiz: 'ventana el lunes temprano' }, { personajeId: 'brayan', matiz: 'pruebas de pago completas' }] },
    { id: 'b', texto: 'Descuento de lanzamiento del 10 %.', autores: ['mariana'], matices: [], estado: 'archivada' },
  ],
  preguntas: [{ indice: 2, autorId: 'luisa', autores: ['luisa'], texto: '¿Apruebas la ventana del lunes?' }],
  supuestos: [{ autorId: 'mariana', texto: 'tope de 500 USD para el piloto.' }],
  opciones: [{ id: 'archivar', texto: 'Archivar todas', accion: 'archivar' }],
  ...cambios,
});
const juntaConResumen: Junta = {
  id: 'j-1', participantes: ['mariana', 'luisa', 'brayan'], estado: 'terminada', tema: 'Piloto', mensajes: [], inicio: AHORA, fin: AHORA,
  resumenEstado: 'listo',
  resumen: {
    tema: 'Piloto', participantes: [], generado: AHORA,
    aportes: [{ areaId: 'devsecops', aporte: 'Pide la ventana del lunes.' }],
    acuerdos: ['Hacer un piloto pequeño'], pendientes: ['Fecha de inicio'],
  },
};

describe('opinión formal desde una tarjeta: la idea es la tarjeta con su contexto', () => {
  it('tarjeta de junta: propuestas (con autores y matices), supuestos, preguntas pendientes y el resumen de la junta', () => {
    const idea = ideaDeTarjeta(tarjetaJunta(), { junta: juntaConResumen, nombreDe });
    expect(idea).toContain('Propuestas de la junta «Piloto»');
    expect(idea).toContain('- Piloto con 20 clientes, condicionado a fusionar el PR de pagos. (Luisa, Brayan; Luisa: ventana el lunes temprano; Brayan: pruebas de pago completas)');
    expect(idea).not.toContain('Descuento de lanzamiento');                        // ya archivada
    expect(idea).toContain('Supuestos usados:\n- Mariana: tope de 500 USD para el piloto.');
    expect(idea).toContain('Preguntas pendientes de Johan:\n- Luisa: ¿Apruebas la ventana del lunes?');
    expect(idea).toContain('Resumen de la junta:');
    expect(idea).toContain('Acuerdos: Hacer un piloto pequeño.');
    expect(idea).toContain('Pendientes: Fecha de inicio.');
    expect(idea).toContain('devsecops: Pide la ventana del lunes.');
  });

  it('sin resumen de la junta, va lo de la tarjeta', () => {
    const idea = ideaDeTarjeta(tarjetaJunta(), { junta: null, nombreDe });
    expect(idea).toContain('Piloto con 20 clientes');
    expect(idea).not.toContain('Resumen de la junta:');
  });

  it('tarjeta de PR: el PR con su estado, CI y cuánto lleva abierto', () => {
    const pr = prGuardado({ ci: 'rojo' });
    const idea = ideaDeTarjeta(decision(), { pr, nombreDe, ahora: '2026-10-23T09:00' });
    expect(idea).toContain('PR #7: Agregar botón de exportar');
    expect(idea).toContain('PR #7 en johan/prueba («Agregar botón de exportar»), rama feature/exportar: abierto, CI en rojo, abierto hace 3 días.');
  });

  it('alerta o hallazgo: su título, su contexto y sus enlaces', () => {
    const alerta = decision({
      tipo: 'alerta', titulo: '2 PRs llevan más de 2 días esperando', contexto: 'Revisa o archiva.', prUrl: undefined,
      enlaces: [{ texto: 'PR #7 en johan/prueba', url: 'https://github.com/johan/prueba/pull/7' }],
    });
    const idea = ideaDeTarjeta(alerta, { nombreDe });
    expect(idea).toContain('Tarjeta de la bandeja (alerta): 2 PRs llevan más de 2 días esperando');
    expect(idea).toContain('Revisa o archiva.');
    expect(idea).toContain('- PR #7 en johan/prueba: https://github.com/johan/prueba/pull/7');
  });

  it('una propuesta del chat: su texto completo', () => {
    const p = decision({ tipo: 'propuesta', titulo: 'Propuesta de Mariana: Subir…', prUrl: undefined, propuesta: { clave: 'k', autorId: 'mariana', texto: 'Subir el precio del plan Pro un 10 %.' } });
    expect(ideaDeTarjeta(p, { nombreDe })).toContain('Propuesta de Mariana: Subir el precio del plan Pro un 10 %.');
  });

  it('el matiz de Johan va aparte, al final', () => {
    const idea = ideaDeTarjeta(tarjetaJunta(), { junta: null, nombreDe, matiz: '¿Cuál harías primero?' });
    expect(idea.trimEnd().endsWith('<matiz_de_johan>\n¿Cuál harías primero?\n</matiz_de_johan>')).toBe(true);
    expect(ideaDeTarjeta(tarjetaJunta(), { junta: null, nombreDe, matiz: '  ' })).not.toContain('matiz_de_johan');
  });
});

describe('opinión formal breve: el esquema', () => {
  const base = { veredicto: 'dudosa', razones: ['Falta la ventana.'], riesgos: ['Lanzar sin pruebas.'], recomendacion: 'Primero la ventana.' };
  const ok = (x: unknown) => esquemaOpinionFormal.safeParse(x).success;

  it('como máximo 3 razones y 3 riesgos, de una frase cada uno, y una recomendación corta', () => {
    expect(ok(base)).toBe(true);
    expect(ok({ ...base, razones: ['a.', 'b.', 'c.', 'd.'] })).toBe(false);
    expect(ok({ ...base, riesgos: ['a.', 'b.', 'c.', 'd.'] })).toBe(false);
    expect(ok({ ...base, razones: ['Una frase. Y otra frase más.'] })).toBe(false);
    expect(ok({ ...base, razones: ['x'.repeat(260)] })).toBe(false);
    expect(ok({ ...base, recomendacion: 'x'.repeat(400) })).toBe(false);
  });

  it('sin marcas de chat dentro; los supuestos en su campo y la respuesta al matiz, opcional', () => {
    expect(ok({ ...base, recomendacion: 'PROPUESTA: hacerlo ya.' })).toBe(false);
    expect(ok({ ...base, razones: ['SUPUESTO: 20 clientes.'] })).toBe(false);
    expect(ok({ ...base, riesgos: ['Pregunta para Johan: ¿cuánto?'] })).toBe(false);
    expect(ok({ ...base, supuestos: ['20 clientes en el piloto.'], respuestaAlMatiz: 'Primero la ventana. Luego el descuento.' })).toBe(true);
    expect(ok({ ...base, supuestos: ['a.', 'b.', 'c.', 'd.'] })).toBe(false);
  });
});
