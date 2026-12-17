import { describe, expect, it } from 'vitest';
import type { Carril, PasoCarril } from '@jt/shared';
import { opcionalesDe, rutaElegida, rutaPropuesta } from './ruta';

const paso = (id: string, agenteId: string, o: Partial<PasoCarril> = {}): PasoCarril =>
  ({ id, areaId: 'desarrollo', agenteId, modelo: 'sonnet', herramientas: [], requiereAprobacion: false, obligatorio: true, ...o });
const tecnico = (id: string, agenteId: string, o: Partial<PasoCarril> = {}) =>
  paso(id, agenteId, { obligatorio: false, clase: 'tecnico', cuando: 'Sumar cuando… (técnico)', ...o });
const consultivo = (id: string, agenteId: string, o: Partial<PasoCarril> = {}) =>
  paso(id, agenteId, { obligatorio: false, clase: 'consultivo', cuando: 'Sumar cuando… (consultivo)', ...o });

const AJUSTE: Carril = {
  id: 'ajuste', nombre: 'Ajuste', topeSemanal: 5, maxOpcionales: 2, pasosOpcionales: true, pasos: [
    paso('aj-brief', 'juan'), consultivo('aj-voz', 'juan-jose'), paso('aj-spec', 'tiffanni'), tecnico('aj-diseno', 'carolina'),
    consultivo('aj-legal', 'maria-elena'), consultivo('aj-metrica', 'sebastian'), tecnico('aj-datos', 'andres'), paso('aj-impl', 'johnatan'),
    paso('aj-suite', 'brayan'), tecnico('aj-seguridad', 'samuel'), paso('aj-pr', 'luisa'), paso('aj-fusion', 'johan'),
  ],
};
const BASE = ['aj-brief', 'aj-spec', 'aj-impl', 'aj-suite', 'aj-pr', 'aj-fusion'];
const ids = (r: { pasoId: string; origen: string }[]) => r.filter((x) => x.origen !== 'quitado').map((x) => x.pasoId);

describe('la ruta que propone Juan', () => {
  it('suma los pasos del catálogo en su lugar, con su motivo, sin importar el orden en que los escribió', () => {
    const { ruta, avisos } = rutaPropuesta(AJUSTE, [
      { pasoId: 'aj-seguridad', origen: 'agregado', motivo: 'Toca el inicio de sesión.' },
      { pasoId: 'aj-diseno', origen: 'agregado', motivo: 'Cambia la pantalla del carrito.' },
    ]);
    expect(ids(ruta)).toEqual(['aj-brief', 'aj-spec', 'aj-diseno', 'aj-impl', 'aj-suite', 'aj-seguridad', 'aj-pr', 'aj-fusion']);
    expect(ruta.find((x) => x.pasoId === 'aj-diseno')).toEqual({ pasoId: 'aj-diseno', origen: 'agregado', motivo: 'Cambia la pantalla del carrito.' });
    expect(avisos).toEqual([]);
  });

  it('nunca quita un paso obligatorio: lo deja y lo avisa', () => {
    const { ruta, avisos } = rutaPropuesta(AJUSTE, [{ pasoId: 'aj-suite', origen: 'quitado', motivo: 'No hace falta.' }]);
    expect(ids(ruta)).toEqual(BASE);
    expect(avisos).toEqual(['El paso aj-suite es obligatorio: no se puede quitar.']);
  });

  it('ignora pasos que no están en el catálogo del carril o están en pausa', () => {
    const pausado: Carril = { ...AJUSTE, pasos: AJUSTE.pasos.map((p) => (p.id === 'aj-voz' ? { ...p, activo: false } : p)) };
    const { ruta, avisos } = rutaPropuesta(pausado, [{ pasoId: 'aj-voz', origen: 'agregado' }, { pasoId: 'nf-plan', origen: 'agregado' }]);
    expect(ids(ruta)).toEqual(BASE);
    expect(avisos).toEqual(['El paso aj-voz está en pausa: no entra.', 'El paso nf-plan no está en el catálogo de Ajuste.']);
  });

  it('suma como máximo los consultivos que permite el carril; los técnicos no tienen límite', () => {
    const { ruta, avisos } = rutaPropuesta(AJUSTE, [
      { pasoId: 'aj-voz', origen: 'agregado' }, { pasoId: 'aj-legal', origen: 'agregado' }, { pasoId: 'aj-metrica', origen: 'agregado' },
      { pasoId: 'aj-diseno', origen: 'agregado' }, { pasoId: 'aj-datos', origen: 'agregado' },
    ]);
    expect(ids(ruta)).toEqual(['aj-brief', 'aj-voz', 'aj-spec', 'aj-diseno', 'aj-legal', 'aj-datos', 'aj-impl', 'aj-suite', 'aj-pr', 'aj-fusion']);
    expect(avisos).toEqual(['El paso aj-metrica no entra: ya hay 2 pasos consultivos, el máximo de este carril.']);
  });

  it('si el diseño de datos toca reglas de Firebase, la revisión de seguridad entra siempre', () => {
    const { ruta } = rutaPropuesta(AJUSTE, [{ pasoId: 'aj-datos', origen: 'agregado', motivo: 'Cambia las reglas de Firestore.' }]);
    expect(ids(ruta)).toContain('aj-seguridad');
    expect(ruta.find((x) => x.pasoId === 'aj-seguridad')?.motivo).toMatch(/Firebase/);
  });

  it('un paso que el catálogo permite quitar queda como quitado, con su motivo', () => {
    const nf: Carril = { ...AJUSTE, id: 'nueva_funcion', nombre: 'Nueva función', pasos: [
      paso('nf-brief', 'juan'), paso('nf-plan', 'asley'), tecnico('nf-datos', 'andres', { cuando: 'Se quita si el plan no toca la base de datos (técnico)' }), paso('nf-backend', 'johnatan'),
    ] };
    const { ruta } = rutaPropuesta(nf, [{ pasoId: 'nf-datos', origen: 'quitado', motivo: 'No hay base de datos.' }]);
    expect(ruta).toEqual([
      { pasoId: 'nf-brief', origen: 'base' }, { pasoId: 'nf-plan', origen: 'base' },
      { pasoId: 'nf-datos', origen: 'quitado', motivo: 'No hay base de datos.' }, { pasoId: 'nf-backend', origen: 'base' },
    ]);
    expect(ids(rutaPropuesta(nf, []).ruta)).toEqual(['nf-brief', 'nf-plan', 'nf-datos', 'nf-backend']);
  });

  it('con los pasos opcionales apagados en el carril, la ruta es la base y Juan lo sabe', () => {
    const { ruta, avisos } = rutaPropuesta({ ...AJUSTE, pasosOpcionales: false }, [{ pasoId: 'aj-diseno', origen: 'agregado' }]);
    expect(ids(ruta)).toEqual(BASE);
    expect(avisos).toEqual(['Los pasos opcionales de Ajuste están apagados: la ruta es la ruta base.']);
  });
});

describe('Johan ajusta la ruta antes de enviar el brief', () => {
  const deJuan = rutaPropuesta(AJUSTE, [{ pasoId: 'aj-diseno', origen: 'agregado', motivo: 'Cambia una pantalla.' }]).ruta;

  it('los pasos que se pueden marcar: los opcionales activos del carril', () => {
    expect(opcionalesDe(AJUSTE).map((p) => p.id)).toEqual(['aj-voz', 'aj-diseno', 'aj-legal', 'aj-metrica', 'aj-datos', 'aj-seguridad']);
    expect(opcionalesDe({ ...AJUSTE, pasosOpcionales: false })).toEqual([]);
  });

  it('suma y quita opcionales; conserva el motivo de Juan en lo que deja', () => {
    const { ruta } = rutaElegida(AJUSTE, deJuan, ['aj-diseno', 'aj-seguridad']);
    expect(ids(ruta)).toEqual(['aj-brief', 'aj-spec', 'aj-diseno', 'aj-impl', 'aj-suite', 'aj-seguridad', 'aj-pr', 'aj-fusion']);
    expect(ruta.find((x) => x.pasoId === 'aj-diseno')?.motivo).toBe('Cambia una pantalla.');
    expect(ruta.find((x) => x.pasoId === 'aj-seguridad')?.motivo).toBe('Lo sumó Johan.');
    expect(ids(rutaElegida(AJUSTE, deJuan, []).ruta)).toEqual(BASE);
  });

  it('las mismas reglas valen para Johan: obligatorios fijos y máximo de consultivos', () => {
    const { ruta, avisos } = rutaElegida(AJUSTE, deJuan, ['aj-voz', 'aj-legal', 'aj-metrica', 'aj-suite']);
    expect(ids(ruta)).toEqual(['aj-brief', 'aj-voz', 'aj-spec', 'aj-legal', 'aj-impl', 'aj-suite', 'aj-pr', 'aj-fusion']);
    expect(avisos).toEqual(['El paso aj-metrica no entra: ya hay 2 pasos consultivos, el máximo de este carril.']);
  });
});
