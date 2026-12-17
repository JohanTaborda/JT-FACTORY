import { describe, expect, it } from 'vitest';
import type { BriefIA, Carril, Peticion } from '@jt/shared';
import { briefDeJuan, pedidoBrief, perfilDeTrabajo, sistemaDePaso } from './brief';

const paso = (id: string, areaId: Carril['pasos'][number]['areaId'], agenteId: string, obligatorio = true, cuando?: string) =>
  ({ id, areaId, agenteId, modelo: 'sonnet' as const, herramientas: [], requiereAprobacion: agenteId === 'johan', obligatorio, ...(cuando ? { cuando } : {}) });

const CARRILES: Carril[] = [
  { id: 'ajuste', nombre: 'Ajuste', topeSemanal: 5, maxOpcionales: 2, pasos: [
    paso('aj-brief', 'gerencia', 'juan'), paso('aj-spec', 'producto', 'tiffanni'),
    paso('aj-diseno', 'producto', 'carolina', false, 'Sumar cuando el cambio modifica una pantalla (técnico)'),
    paso('aj-impl', 'desarrollo', 'johnatan'), paso('aj-fusion', 'gerencia', 'johan'),
  ] },
  { id: 'investigar', nombre: 'Investigar', topeSemanal: 5, maxOpcionales: 2, pasos: [
    paso('in-brief', 'gerencia', 'juan'), paso('in-informe', 'revops', 'jimena'),
  ] },
];

const peticion = (p: Partial<Peticion> = {}): Peticion => ({
  id: 'pet-7', texto: 'El botón de pagar no se ve en móviles', modo: 'ajuste', archivos: [], repo: 'JohanTaborda/tienda',
  carrilId: 'ajuste', areaDestinoId: 'producto', estado: 'recibida', fecha: '2026-12-16T10:00', ...p,
});

const respuesta = (r: Partial<BriefIA> = {}): BriefIA => ({
  carrilId: 'ajuste', areaId: 'producto', motivo: 'Es un cambio pequeño en una app existente.',
  ruta: [{ pasoId: 'aj-brief', origen: 'base' }, { pasoId: 'aj-diseno', origen: 'agregado', motivo: 'Toca una pantalla.' }],
  supuestos: ['El problema es en iPhone y Android.'], preguntas: [], prompt: '<brief id="pet-7" carril="ajuste" area="producto">…</brief>', ...r,
});

describe('prompt de un paso', () => {
  it('toma solo el bloque <trabajo> del perfil', () => {
    expect(perfilDeTrabajo('<trabajo>\nCargo: Asistente.\n</trabajo>\n<conversacion>\nTono: claro.\n</conversacion>')).toBe('<trabajo>\nCargo: Asistente.\n</trabajo>');
  });

  it('une el prompt base de trabajo (con nombre y cargo), el <trabajo> y las instrucciones del paso', () => {
    const s = sistemaDePaso({ base: 'Eres {{nombre}}, {{cargo}}.', nombre: 'Juan', cargo: 'Asistente de Gerencia', trabajo: '<trabajo>x</trabajo>', instrucciones: '<tarea>y</tarea>' });
    expect(s).toBe('Eres Juan, Asistente de Gerencia.\n\n<trabajo>x</trabajo>\n\n<tarea>y</tarea>');
  });
});

describe('pedido a Juan', () => {
  it('lleva la petición, el repositorio, la ruta base de cada carril y las memorias', () => {
    const m = pedidoBrief({ peticion: peticion(), carriles: CARRILES, repositorio: { nombre: 'JohanTaborda/tienda', clonado: true }, memorias: ['A Johan le gustan los briefs cortos.'] });
    expect(m).toContain('<peticion id="pet-7">\nEl botón de pagar no se ve en móviles\n</peticion>');
    expect(m).toContain('JohanTaborda/tienda');
    expect(m).toContain('carpeta de trabajo');
    expect(m).toMatch(/Ajuste \(ajuste\): Juan arma el brief → Tiffanni .*→ Johan/);
    expect(m).not.toContain('Carolina');
    expect(m).toContain('A Johan le gustan los briefs cortos.');
  });

  it('dice si Johan ya eligió el carril', () => {
    expect(pedidoBrief({ peticion: peticion({ carrilElegido: true }), carriles: CARRILES, memorias: [] })).toMatch(/Johan eligió el carril Ajuste/);
    expect(pedidoBrief({ peticion: peticion(), carriles: CARRILES, memorias: [] })).not.toMatch(/Johan eligió/);
  });

  it('sin repositorio, lo dice', () => {
    expect(pedidoBrief({ peticion: peticion({ repo: undefined, modo: 'nuevo' }), carriles: CARRILES, memorias: [] })).toMatch(/Sin repositorio/);
  });
});

describe('brief de Juan', () => {
  it('usa la ruta base del carril: los pasos opcionales se activan al final de la fase', () => {
    const b = briefDeJuan(respuesta(), { peticion: peticion(), carriles: CARRILES });
    expect(b.ruta).toEqual([
      { pasoId: 'aj-brief', origen: 'base' }, { pasoId: 'aj-spec', origen: 'base' },
      { pasoId: 'aj-impl', origen: 'base' }, { pasoId: 'aj-fusion', origen: 'base' },
    ]);
    expect(b).toMatchObject({ carrilId: 'ajuste', areaId: 'producto', version: 1, estado: 'enviado', supuestos: ['El problema es en iPhone y Android.'] });
  });

  it('con preguntas, espera respuestas; con "Revisar brief", espera la revisión', () => {
    expect(briefDeJuan(respuesta({ preguntas: ['¿Qué navegador?'] }), { peticion: peticion(), carriles: CARRILES }).estado).toBe('esperando_respuestas');
    expect(briefDeJuan(respuesta(), { peticion: peticion({ revisar: true }), carriles: CARRILES }).estado).toBe('en_revision');
  });

  it('si Johan eligió el carril, Juan no lo cambia', () => {
    const b = briefDeJuan(respuesta({ carrilId: 'investigar', areaId: 'revops' }), { peticion: peticion({ carrilElegido: true }), carriles: CARRILES });
    expect(b.carrilId).toBe('ajuste');
    expect(b.areaId).toBe('producto');
  });

  it('si Juan elige otro carril, la ruta y el área son las de ese carril', () => {
    const b = briefDeJuan(respuesta({ carrilId: 'investigar', areaId: 'desarrollo' }), { peticion: peticion(), carriles: CARRILES });
    expect(b.carrilId).toBe('investigar');
    expect(b.areaId).toBe('revops');
    expect(b.ruta.map((r) => r.pasoId)).toEqual(['in-brief', 'in-informe']);
  });
});
