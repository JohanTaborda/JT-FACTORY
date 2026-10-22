// Memoria de los personajes (sección "Memoria"): qué memorias van en cada llamada y cómo nacen,
// de una conversación cerrada o de una decisión de Johan.
import type { Decision, Memoria, ResumenConversacion } from '@jt/shared';

/** Las más relevantes de un personaje: por importancia y, a igual importancia, las más recientes. */
export const seleccionarMemorias = (memorias: Memoria[], personajeId: string, max: number) =>
  memorias
    .filter((m) => m.coordinadorId === personajeId)
    .sort((a, b) => b.importancia - a.importancia || b.fecha.localeCompare(a.fecha))
    .slice(0, max);

const IMPORTANCIA: Record<Decision['prioridad'], number> = { urgente: 4, alta: 3, media: 2, baja: 2 };

/** Una decisión de Johan (resuelta o archivada) como memoria del coordinador del área afectada. */
export function memoriaDeDecision(d: Decision, coordinadorId: string, id: string): Memoria {
  const opcion = d.opciones.find((o) => o.id === d.eleccion)?.texto ?? d.eleccion ?? d.estado;
  return {
    id,
    coordinadorId,
    tipo: 'decision',
    contenido: `Johan eligió «${opcion}» en «${d.titulo}».${d.resultado ? ` ${d.resultado}` : ''}`,
    importancia: IMPORTANCIA[d.prioridad],
    fecha: d.resueltaEn ?? d.creada,
  };
}

/** Al cerrar una conversación: el resumen con su importancia y cada hecho clave, uno menos importante. */
export function memoriasDeResumen(r: ResumenConversacion, personajeId: string, fecha: string, nuevoId: () => string): Memoria[] {
  return [
    { id: nuevoId(), coordinadorId: personajeId, tipo: 'resumen', contenido: r.resumen, importancia: r.importancia, fecha },
    ...r.hechos.map((h): Memoria => ({ id: nuevoId(), coordinadorId: personajeId, tipo: 'hecho', contenido: h, importancia: Math.max(1, r.importancia - 1), fecha })),
  ];
}
