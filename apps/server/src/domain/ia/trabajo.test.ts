import { describe, expect, it } from 'vitest';
import type { AreaId, Corrida, Peticion, RegistroPaso } from '@jt/shared';
import { detalleCorrida, lineasCorridasActivas, lineasTrabajo } from './trabajo';

const AREAS: Record<string, AreaId> = { juan: 'gerencia', tiffanni: 'producto', carolina: 'producto', asley: 'desarrollo', camila: 'desarrollo', brayan: 'qa', luisa: 'devsecops' };
const NOMBRES: Record<string, string> = { juan: 'Juan', tiffanni: 'Tiffanni', carolina: 'Carolina', asley: 'Asley', camila: 'Camila', brayan: 'Brayan', luisa: 'Luisa' };
const areaDe = (id: string) => AREAS[id];
const nombreDe = (id: string) => NOMBRES[id] ?? id;

const paso = (pasoId: string, agenteId: string, resumen: string, cambios: Partial<RegistroPaso> = {}): RegistroPaso => ({
  pasoId, agenteId, inicio: '2026-12-17T10:00', fin: '2026-12-17T10:05', resultado: 'ok', resumen, archivos: [], tokens: 1000, ...cambios,
});
const corrida = (cambios: Partial<Corrida> = {}): Corrida => ({
  id: 'c-6', carrilId: 'nueva_funcion', peticionId: 'p-6', repo: 'JohanTaborda/factory-pruebas', pasoActual: 9, intentosPaso: 0,
  estado: 'terminada', tokens: 365379, inicio: '2026-12-17T09:00', fin: '2026-12-17T11:00', prNumero: 9,
  registro: [
    paso('nf-brief', 'juan', 'Armó el brief del botón para vaciar el carrito.'),
    paso('nf-spec', 'tiffanni', 'Spec con 4 criterios: confirmar antes de vaciar y botón deshabilitado sin productos.'),
    paso('nf-diseno', 'carolina', 'Diseñó 3 pantallas en Stitch: carrito con botón, confirmación y carrito vacío.'),
    paso('nf-impl', 'camila', 'Agregó el botón Vaciar carrito con confirmación.', { archivos: ['src/carrito.ts', 'src/main.ts'], commit: 'a1b2c3d' }),
    paso('nf-pr', 'luisa', 'Abrió el PR #9.'),
  ],
  spec: '# Vaciar carrito\n- Confirmar antes de vaciar.',
  diseno: '## Diseño\nBotón secundario rojo bajo el total.',
  pantallas: [{ id: 's1', titulo: 'Carrito con botón vaciar', archivo: 'x.png' } as never],
  plan: 'Solo frontend: Camila.',
  especialistas: ['camila'],
  ...cambios,
});
const peticion = (cambios: Partial<Peticion> = {}): Peticion => ({
  id: 'p-6', texto: 'Agregar un botón para vaciar el carrito con confirmación.', modo: 'ajuste', archivos: [], carrilId: 'nueva_funcion',
  areaDestinoId: 'producto', estado: 'terminada', fecha: '2026-12-17T09:00', ...cambios,
});
const peticiones = { 'p-6': peticion() };

describe('lo que cada personaje recuerda de las corridas (<tu_trabajo>)', () => {
  it('Carolina recuerda la corrida, el pedido y lo que hizo su área, con sus palabras reales', () => {
    const l = lineasTrabajo({ areaId: 'producto', corridas: [corrida()], peticiones, areaDe, nombreDe });
    expect(l[0]).toBe('- c-6 · Nueva función · JohanTaborda/factory-pruebas · terminada (PR #9) · 17 dic: «Agregar un botón para vaciar el carrito con confirmación.»');
    expect(l).toContain('  · Carolina, diseño (listo): Diseñó 3 pantallas en Stitch: carrito con botón, confirmación y carrito vacío.');
    expect(l).toContain('  · Tiffanni, spec (listo): Spec con 4 criterios: confirmar antes de vaciar y botón deshabilitado sin productos.');
    expect(l.join('\n')).not.toContain('Camila');            // el trabajo de otra área no va en el suyo
  });

  it('un área que no participó no ve la corrida; Gerencia (Juan) las ve todas', () => {
    expect(lineasTrabajo({ areaId: 'revops', corridas: [corrida()], peticiones, areaDe, nombreDe })).toEqual(['- Tu área no ha trabajado en corridas todavía.']);
    const g = lineasTrabajo({ areaId: 'gerencia', corridas: [corrida(), corrida({ id: 'c-7', registro: [paso('aj-spec', 'tiffanni', 'Spec.')] })], peticiones, areaDe, nombreDe });
    expect(g.filter((x) => x.startsWith('- c-'))).toHaveLength(2);
  });

  it('las más recientes primero, hasta 10, y los resúmenes largos se recortan', () => {
    const muchas = Array.from({ length: 12 }, (_, i) => corrida({ id: `c-${i + 1}`, inicio: `2026-12-${String(i + 1).padStart(2, '0')}T09:00`, registro: [paso('nf-diseno', 'carolina', 'x'.repeat(500))] }));
    const l = lineasTrabajo({ areaId: 'producto', corridas: muchas, peticiones, areaDe, nombreDe });
    const ids = l.filter((x) => x.startsWith('- c-')).map((x) => x.split(' · ')[0]);
    expect(ids).toEqual(['- c-12', '- c-11', '- c-10', '- c-9', '- c-8', '- c-7', '- c-6', '- c-5', '- c-4', '- c-3']);
    expect(Math.max(...l.map((x) => x.length))).toBeLessThan(320);
  });
});

describe('las corridas de ahora en <tu_area>', () => {
  it('cuenta lo que hay en curso y en cola, y detalla las que tocan el área', () => {
    const activas = [
      corrida({ id: 'c-9', carrilId: 'ajuste', estado: 'en_curso', prNumero: undefined, registro: [paso('aj-brief', 'juan', 'Brief.'), paso('aj-spec', 'tiffanni', 'Spec del buscador.')] }),
      corrida({ id: 'c-10', carrilId: 'ajuste', estado: 'en_cola', registro: [], motivoEspera: 'Hay 2 corridas en curso.' }),
      corrida(),
    ];
    const l = lineasCorridasActivas({ areaId: 'producto', corridas: activas, peticiones, areaDe, nombreDe });
    expect(l[0]).toBe('- Corridas en la fábrica ahora: 1 en curso, 1 en cola, 0 esperan a Johan.');
    expect(l).toContain('- c-9 · Ajuste · JohanTaborda/factory-pruebas · en curso; último paso: Tiffanni, spec.');
    expect(l.join('\n')).not.toContain('c-10');               // no ha pasado por Producto
    expect(lineasCorridasActivas({ areaId: 'producto', corridas: [corrida()], peticiones, areaDe, nombreDe }))
      .toEqual(['- Corridas en la fábrica ahora: ninguna en curso ni en cola.']);
  });
});

describe('consultar una corrida en detalle (herramienta de solo lectura)', () => {
  it('el resumen trae el pedido, todos los pasos con archivos y commit, y el PR', () => {
    const r = detalleCorrida(corrida(), peticion(), 'resumen', nombreDe);
    expect(r).toContain('Corrida c-6 · Nueva función · JohanTaborda/factory-pruebas · terminada');
    expect(r).toContain('Pedido de Johan: Agregar un botón para vaciar el carrito con confirmación.');
    expect(r).toContain('Camila, desarrollo (listo): Agregó el botón Vaciar carrito con confirmación. Archivos: src/carrito.ts, src/main.ts. Commit a1b2c3d.');
    expect(r).toContain('PR #9');
  });

  it('devuelve la spec, el diseño con sus pantallas y el plan; si no existen, lo dice', () => {
    expect(detalleCorrida(corrida(), peticion(), 'spec', nombreDe)).toContain('- Confirmar antes de vaciar.');
    const d = detalleCorrida(corrida(), peticion(), 'diseno', nombreDe);
    expect(d).toContain('Botón secundario rojo bajo el total.');
    expect(d).toContain('Pantallas: Carrito con botón vaciar');
    expect(detalleCorrida(corrida(), peticion(), 'plan', nombreDe)).toContain('Especialistas: Camila');
    expect(detalleCorrida(corrida({ spec: undefined }), peticion(), 'spec', nombreDe)).toContain('Esta corrida no tiene spec.');
    expect(detalleCorrida(corrida(), peticion(), 'brief', nombreDe)).toContain('Esta corrida no tiene brief guardado.');
  });

  it('nunca devuelve más de 12.000 caracteres', () => {
    const r = detalleCorrida(corrida({ spec: 'y'.repeat(50000) }), peticion(), 'spec', nombreDe);
    expect(r.length).toBeLessThanOrEqual(12000);
    expect(r).toMatch(/\(recortado\)$/);
  });
});
