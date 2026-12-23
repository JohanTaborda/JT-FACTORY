import type { Corrida, Peticion } from '@jt/shared';
import { describe, expect, it } from 'vitest';
import { mensajeDePaso } from './mensajes';

const peticion = {
  id: 'p-1', texto: 'Envío gratis visible', modo: 'ajuste', archivos: [], estado: 'en_curso', fecha: '2026-12-16', revisar: false,
  brief: { carrilId: 'ajuste', areaId: 'producto', motivo: 'm', prompt: '<brief>Mostrar el envío gratis.</brief>', ruta: [], supuestos: ['Solo en el carrito.'],
    preguntas: ['¿Desde cuánto?', '¿También en móvil?'], respuestas: ['Desde 100.000', ''], estado: 'enviado', version: 2 },
} as unknown as Peticion;
const corrida: Corrida = {
  id: 'c-7', carrilId: 'ajuste', repo: 'JohanTaborda/tienda', rama: 'feature/corrida-7-envio', pasoActual: 3, intentosPaso: 0, estado: 'en_curso', tokens: 0, inicio: 'x',
  spec: '## Objetivo\nMostrar el envío.', pendiente: 'Falta el caso del carrito vacío.',
  registro: [
    { pasoId: 'aj-spec', agenteId: 'tiffanni', inicio: 'a', fin: 'b', resultado: 'ok', resumen: 'Escribió la spec.', archivos: [], tokens: 10 },
    { pasoId: 'aj-legal', agenteId: 'maria-elena', inicio: 'a', fin: 'b', resultado: 'ok', resumen: 'Sin riesgos.', archivos: [], tokens: 5, aporte: 'No hay datos personales.' },
    { pasoId: 'aj-impl', agenteId: 'camila', inicio: 'a', fin: 'b', resultado: 'fallo', resumen: 'Falló.', archivos: [], tokens: 5 },
  ],
};
const paso = { id: 'aj-impl', areaId: 'desarrollo' as const, agenteId: 'johnatan', modelo: 'sonnet' as const, herramientas: [], requiereAprobacion: false, obligatorio: true };

describe('el mensaje de un paso', () => {
  it('lleva el brief, las respuestas, la spec, los aportes, lo hecho, lo pendiente y lo propio del paso', () => {
    const m = mensajeDePaso({ peticion, corrida, paso, nombres: { tiffanni: 'Tiffanni', 'maria-elena': 'María Elena' }, extra: { diff: 'src/a.ts | 2 +', vacio: '  ' } });
    expect(m).toMatch(/^Corrida #7 en JohanTaborda\/tienda, rama feature\/corrida-7-envio\. Tu paso: implementa con la prueba primero\./);
    expect(m).toContain('<brief>\n<brief>Mostrar el envío gratis.</brief>\n</brief>');
    expect(m).toContain('- ¿Desde cuánto?\n  → Desde 100.000');
    expect(m).not.toContain('¿También en móvil?');
    expect(m).toContain('<spec>\n## Objetivo\nMostrar el envío.\n</spec>');
    expect(m).toContain('## María Elena (hace la revisión legal)\nNo hay datos personales.');
    expect(m).toContain('- Tiffanni: Escribió la spec.');
    // El fallo no va entre lo hecho; como es un reintento del mismo paso, va como intento anterior.
    expect(m).not.toContain('- Camila: Falló.');
    expect(m).toContain('<intento_anterior>\nTu intento anterior en este paso falló: Falló.\n</intento_anterior>');
    expect(m).toContain('<pendiente>\nFalta el caso del carrito vacío.\n</pendiente>');
    expect(m).toContain('<diff>\nsrc/a.ts | 2 +\n</diff>');
    expect(m).not.toContain('<vacio>');
    expect(m).not.toContain('<adjuntos>');
  });

  it('el fallo de otro paso no aparece como intento anterior', () => {
    const m = mensajeDePaso({ peticion, corrida, paso: { ...paso, id: 'aj-revision' }, nombres: {} });
    expect(m).not.toContain('<intento_anterior>');
  });

  it('con adjuntos, dice dónde están en la copia', () => {
    const conAdjuntos = { ...peticion, archivos: [{ id: 'a-1', nombre: 'captura.png', tipo: 'image/png', tamano: 2048 }] } as Peticion;
    const m = mensajeDePaso({ peticion: conAdjuntos, corrida, paso, nombres: {}, carpetaAdjuntos: '.fabrica/adjuntos' });
    expect(m).toContain('<adjuntos>\n- .fabrica/adjuntos/captura.png (imagen, 2.0 KB)');
    expect(m.indexOf('<adjuntos>')).toBeLessThan(m.indexOf('<brief>'));
  });
});
