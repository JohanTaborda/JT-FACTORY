import type { Brief, Carril, Corrida } from '@jt/shared';
import { describe, expect, it } from 'vitest';
import { agenteDelPaso, corridaDeRama, nombreRama, rutaDeCorrida, tipoDePaso, transicion } from './pasos';

const paso = (id: string, extra: Partial<Carril['pasos'][number]> = {}) => ({
  id, areaId: 'desarrollo' as const, agenteId: 'johnatan', modelo: 'sonnet' as const, herramientas: [], requiereAprobacion: false, obligatorio: true, ...extra,
});
const AJUSTE: Carril = {
  id: 'ajuste', nombre: 'Ajuste', topeSemanal: 5, maxOpcionales: 2,
  pasos: [
    paso('aj-brief', { areaId: 'gerencia', agenteId: 'juan' }),
    paso('aj-spec', { areaId: 'producto', agenteId: 'tiffanni' }),
    paso('aj-diseno', { areaId: 'producto', agenteId: 'carolina', obligatorio: false, cuando: 'Sumar cuando…' }),
    paso('aj-impl'),
    paso('aj-revision', { agenteId: 'asley' }),
    paso('aj-suite', { areaId: 'qa', agenteId: 'brayan' }),
    paso('aj-pr', { areaId: 'devsecops', agenteId: 'luisa' }),
    paso('aj-fusion', { areaId: 'gerencia', agenteId: 'johan', requiereAprobacion: true }),
  ],
};
const corrida = (extra: Partial<Corrida> = {}): Corrida => ({
  id: 'c-7', carrilId: 'ajuste', pasoActual: 1, intentosPaso: 0, estado: 'en_curso', tokens: 0, inicio: '2026-12-16T10:00:00-05:00', ...extra,
});
const ruta = rutaDeCorrida(AJUSTE);
const ids = (r: { id: string }[]) => r.map((p) => p.id);

describe('ruta de una corrida', () => {
  it('sin brief es la ruta base del carril (sin los opcionales)', () => {
    expect(ids(ruta)).toEqual(['aj-brief', 'aj-spec', 'aj-impl', 'aj-revision', 'aj-suite', 'aj-pr', 'aj-fusion']);
  });

  it('con brief sigue su ruta sin lo quitado e ignora pasos que el carril no tiene', () => {
    const brief = { ruta: [
      { pasoId: 'aj-brief', origen: 'base' }, { pasoId: 'aj-spec', origen: 'base' }, { pasoId: 'aj-diseno', origen: 'agregado' },
      { pasoId: 'aj-inventado', origen: 'agregado' }, { pasoId: 'aj-impl', origen: 'base' }, { pasoId: 'aj-revision', origen: 'quitado' },
    ] } as Brief;
    expect(ids(rutaDeCorrida(AJUSTE, brief))).toEqual(['aj-brief', 'aj-spec', 'aj-diseno', 'aj-impl']);
  });
});

describe('tipo y agente de cada paso', () => {
  it('reconoce el tipo por el sufijo del paso', () => {
    expect(['aj-brief', 'aj-spec', 'aj-impl', 'nf-backend', 'co-fix', 'aj-revision', 'aj-suite', 'aj-pr', 'aj-fusion', 'aj-diseno'].map((id) => tipoDePaso(paso(id))))
      .toEqual(['brief', 'spec', 'impl', 'impl', 'impl', 'revision', 'suite', 'pr', 'fusion', 'aporte']);
  });

  it('la implementación la hace el especialista que eligió la spec', () => {
    expect(agenteDelPaso(paso('aj-impl'), corrida({ especialista: 'camila' }))).toBe('camila');
    expect(agenteDelPaso(paso('aj-impl'), corrida())).toBe('johnatan');
    expect(agenteDelPaso(paso('aj-revision', { agenteId: 'asley' }), corrida({ especialista: 'camila' }))).toBe('asley');
  });
});

describe('ramas de las corridas', () => {
  it('la rama sigue Gitflow: feature (o bugfix en Corrección), el número y el resumen', () => {
    expect(nombreRama(corrida(), 'Cambiar el color del botón Pagar')).toBe('feature/corrida-7-cambiar-el-color-del-boton');
    expect(nombreRama(corrida({ carrilId: 'correccion' }), 'Error al pagar')).toBe('bugfix/corrida-7-error-al-pagar');
  });

  it('de la rama de un PR sale su corrida', () => {
    expect(corridaDeRama('feature/corrida-7-cambiar-color')).toBe('c-7');
    expect(corridaDeRama('bugfix/corrida-12')).toBe('c-12');
    expect(corridaDeRama('feature/corrida-x')).toBeNull();
    expect(corridaDeRama('feature/otra-cosa')).toBeNull();
  });
});

describe('transición tras un paso', () => {
  const reglas = { reintentosMax: 3, maxVueltas: 2 };

  it('ok: sigue al paso siguiente en la cola, sin intentos ni error', () => {
    const c = transicion(corrida({ pasoActual: 1, intentosPaso: 1, error: 'antes' }), ruta, { tipo: 'ok' }, reglas);
    expect(c).toMatchObject({ pasoActual: 2, estado: 'en_cola', intentosPaso: 0 });
    expect(c.error).toBeUndefined();
  });

  it('ok antes de la fusión: la corrida espera a Johan', () => {
    expect(transicion(corrida({ pasoActual: 5 }), ruta, { tipo: 'ok' }, reglas)).toMatchObject({ pasoActual: 6, estado: 'esperando_aprobacion' });
  });

  it('volver: regresa a la implementación con lo que pidió la revisión, hasta 2 veces', () => {
    const c = transicion(corrida({ pasoActual: 3 }), ruta, { tipo: 'volver', motivo: 'Falta validar el total.' }, reglas);
    expect(c).toMatchObject({ pasoActual: 2, estado: 'en_cola', vueltas: 1, pendiente: 'Falta validar el total.', intentosPaso: 0 });
    const d = transicion(corrida({ pasoActual: 4, vueltas: 1 }), ruta, { tipo: 'volver', motivo: 'Suite en rojo.' }, reglas);
    expect(d).toMatchObject({ pasoActual: 2, vueltas: 2 });
  });

  it('volver por tercera vez: la corrida espera una decisión de Johan', () => {
    const c = transicion(corrida({ pasoActual: 4, vueltas: 2 }), ruta, { tipo: 'volver', motivo: 'Suite en rojo.' }, reglas);
    expect(c).toMatchObject({ pasoActual: 4, estado: 'esperando_aprobacion', vueltas: 3, error: 'Suite en rojo.' });
  });

  it('fallo: reintenta el mismo paso y a la tercera espera una decisión', () => {
    expect(transicion(corrida({ pasoActual: 2 }), ruta, { tipo: 'fallo', error: 'Docker no responde.' }, reglas))
      .toMatchObject({ pasoActual: 2, estado: 'en_cola', intentosPaso: 1, error: 'Docker no responde.' });
    expect(transicion(corrida({ pasoActual: 2, intentosPaso: 2 }), ruta, { tipo: 'fallo', error: 'otra vez' }, reglas))
      .toMatchObject({ pasoActual: 2, estado: 'esperando_aprobacion', intentosPaso: 3 });
  });
});
