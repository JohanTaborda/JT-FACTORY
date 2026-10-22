// El elenco de la oficina: las 8 áreas (data/areas.json) y los 25 personajes (data/personajes.json).
// No son datos de ejemplo: los usan el modo real y el de Demostración, y en la fase 9 también el
// servidor. La zona y los puestos de cada área salen de data/layout.json.
import type { Area, AreaId, ConfigModelos, Coordinador, Personaje } from '@jt/shared';
import areasJson from '@data/areas.json';
import personajesJson from '@data/personajes.json';
import modelosJson from '@data/modelos.json';
import { areasLayout, layout, puestos, rectTam } from '@/plano';

/** Punto de paso del pasillo frente a la entrada (misma x). */
const puntoDePaso = (x: number) => layout.puntosDePaso.find((p) => Math.abs(p.pos[0] - x) < 0.01)?.id ?? '';

type AreaJson = Pick<Area, 'nombre' | 'color' | 'coordinadorId'> & { id: AreaId };

export const areasOficina: Area[] = (areasJson as AreaJson[]).map((a) => {
  const l = areasLayout[a.id];
  const [ancho, fondo] = rectTam(l.rect);
  return {
    ...a,
    zona: { x: l.rect[0], z: l.rect[1], ancho, fondo },
    puestos: puestos
      .filter((p) => p.areaId === a.id)
      .map((p) => ({ id: p.id, posicion: [p.pos[0], 0, p.pos[1]], rotacionY: p.rotY, ocupadoPor: null })),
    puntoEntrada: puntoDePaso(l.entrada[0]),
  };
});

const conversacion = (modelosJson as ConfigModelos).usos.conversacion;

/**
 * Los 25 personajes, cada uno en su puesto y sin trabajo hasta que llegue una corrida. Los que
 * conversan con IA (los que tienen perfil) toman su modelo y su esfuerzo de data/modelos.json.
 */
export const personajesOficina = (): (Personaje | Coordinador)[] =>
  structuredClone(personajesJson as (Personaje & { perfil?: string })[]).map((p) =>
    p.perfil ? { ...p, perfil: p.perfil, modeloIA: conversacion.modelo, esfuerzoIA: conversacion.esfuerzo } : p);
