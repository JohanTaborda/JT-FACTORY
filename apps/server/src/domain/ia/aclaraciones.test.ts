import { describe, expect, it } from 'vitest';
import type { Mensaje, RevisionAclaracion } from '@jt/shared';
import { filtrarAclaraciones, pedidoRevision, IMPACTO_ALTO } from './aclaraciones';
import type { ParticipanteJunta } from './juntas';

const PARTICIPANTES: ParticipanteJunta[] = [
  { id: 'asley', nombre: 'Asley', cargo: 'Coordinadora de Desarrollo', areaId: 'desarrollo' },
  { id: 'carolina', nombre: 'Carolina', cargo: 'Especialista en diseño', areaId: 'producto' },
  { id: 'luisa', nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' },
  { id: 'brayan', nombre: 'Brayan', cargo: 'Coordinador de Calidad', areaId: 'qa' },
];
const IDS = PARTICIPANTES.map((p) => p.id);
const r = (autorId: string, texto: string): Mensaje => ({ rol: 'coordinador', autorId, texto, fecha: '2026-10-23T10:00' });
const RONDA: Mensaje[] = [
  r('asley', 'Desarrollo puede tenerlo en dos semanas si reutilizamos el módulo de pagos actual.'),
  r('carolina', 'El diseño usa animaciones 3D en cada tarjeta del catálogo, también en móvil.'),
  r('luisa', 'El despliegue necesita una ventana el lunes temprano y el PR de pagos fusionado.'),
  r('brayan', 'Calidad pide pruebas de extremo a extremo del pago con tarjeta antes de lanzar.'),
];
const rev = (cambios: Partial<RevisionAclaracion> = {}): RevisionAclaracion => ({
  pregunta: '¿Las animaciones 3D son obligatorias en móvil? Cambian el plazo de Desarrollo.',
  para: 'carolina', cita: 'animaciones 3D en cada tarjeta del catálogo', impacto: 5, motivo: 'plazo', ...cambios,
});

describe('aclaraciones entre áreas: el filtro', () => {
  it('lo esperado casi siempre: pregunta nula, y no pasa nada', () => {
    const propuestas = IDS.map((autorId) => ({ autorId, revision: { pregunta: null, para: null, cita: null, impacto: null, motivo: null } }));
    expect(filtrarAclaraciones(propuestas, RONDA, IDS, 2)).toEqual([]);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: null }], RONDA, IDS, 2)).toEqual([]);   // JSON inválido
  });

  it('pasa una pregunta que cita algo concreto que dijo el otro y tiene impacto alto', () => {
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev() }], RONDA, IDS, 2)).toEqual([{
      autorId: 'asley', paraId: 'carolina', pregunta: '¿Las animaciones 3D son obligatorias en móvil? Cambian el plazo de Desarrollo.',
      cita: 'animaciones 3D en cada tarjeta del catálogo', impacto: 5, motivo: 'plazo',
    }]);
    // La cita se compara sin mayúsculas, tildes, comillas ni puntuación.
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ cita: '«Animaciones 3d en cada tarjeta del catalogo»' }) }], RONDA, IDS, 2)).toHaveLength(1);
  });

  it('sin cita, con una cita que el otro no dijo o demasiado corta, no pasa', () => {
    for (const cita of [null, '', 'animaciones en realidad virtual', '3D']) {
      expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ cita }) }], RONDA, IDS, 2), String(cita)).toEqual([]);
    }
    // La cita tiene que ser de quien recibe la pregunta, no de otro participante.
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ para: 'luisa' }) }], RONDA, IDS, 2)).toEqual([]);
  });

  it('solo impacto alto (4 o más): una pregunta de conocimiento general del otro oficio no pasa', () => {
    expect(IMPACTO_ALTO).toBe(4);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ impacto: 3 }) }], RONDA, IDS, 2)).toEqual([]);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ impacto: null }) }], RONDA, IDS, 2)).toEqual([]);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ pregunta: '¿Qué es la colorimetría?', impacto: 2 }) }], RONDA, IDS, 2)).toEqual([]);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ impacto: 4 }) }], RONDA, IDS, 2)).toHaveLength(1);
  });

  it('nadie se pregunta a sí mismo ni a alguien fuera de la junta o que no respondió en la ronda', () => {
    expect(filtrarAclaraciones([{ autorId: 'carolina', revision: rev() }], RONDA, IDS, 2)).toEqual([]);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev({ para: 'mariana' }) }], RONDA, IDS, 2)).toEqual([]);
    expect(filtrarAclaraciones([{ autorId: 'asley', revision: rev() }], RONDA.filter((m) => m.autorId !== 'carolina'), IDS, 2)).toEqual([]);
  });

  it('máximo por ronda, una por participante; pasan las de mayor impacto y, a igual impacto, en el orden de la junta', () => {
    const propuestas = [
      { autorId: 'asley', revision: rev({ impacto: 4 }) },
      { autorId: 'asley', revision: rev({ impacto: 5, pregunta: 'Otra de Asley' }) },          // segunda de Asley: no
      { autorId: 'carolina', revision: rev({ para: 'asley', cita: 'reutilizamos el módulo de pagos actual', impacto: 4, pregunta: '¿El módulo actual soporta el nuevo diseño?' }) },
      { autorId: 'luisa', revision: rev({ para: 'brayan', cita: 'pruebas de extremo a extremo del pago con tarjeta', impacto: 5, pregunta: '¿Las pruebas corren en el pipeline?' }) },
      { autorId: 'brayan', revision: rev({ para: 'luisa', cita: 'una ventana el lunes temprano', impacto: 4, pregunta: '¿Da tiempo de probar antes del lunes?' }) },
    ];
    const pasan = filtrarAclaraciones(propuestas, RONDA, IDS, 2);
    expect(pasan.map((a) => `${a.autorId}→${a.paraId}`)).toEqual(['luisa→brayan', 'asley→carolina']);
    expect(pasan[1].pregunta).toBe(rev().pregunta);
    expect(filtrarAclaraciones(propuestas, RONDA, IDS, 3).map((a) => a.autorId)).toEqual(['luisa', 'asley', 'carolina']);
    expect(filtrarAclaraciones(propuestas, RONDA, IDS, 0)).toEqual([]);
  });
});

describe('aclaraciones entre áreas: el pedido de la revisión', () => {
  it('lleva la regla, un ejemplo válido y uno descartado, las respuestas de los demás y el formato JSON', () => {
    const p = pedidoRevision(PARTICIPANTES[0], 'Lanzamiento', RONDA, PARTICIPANTES);
    expect(p).toContain('Carolina (carolina, área producto): El diseño usa animaciones 3D');
    expect(p).not.toContain('Asley (asley, área desarrollo):');               // no se revisa a sí misma
    expect(p).toContain('cita');
    expect(p).toMatch(/alcance, (el )?costo, (el )?plazo, (el )?riesgo o la forma de implementar/);
    expect(p).toContain('Ejemplo válido');
    expect(p).toContain('Ejemplo descartado');
    expect(p).toContain('colorimetría');
    expect(p).toContain('"pregunta": null');
  });
});
