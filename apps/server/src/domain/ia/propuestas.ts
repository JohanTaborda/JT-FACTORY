// Propuestas (tabla "Qué llega": "Un coordinador propuso algo en el chat"): cada línea PROPUESTA de
// un personaje se vuelve una decisión de la bandeja, del área de quien la hizo, con el enlace a la
// conversación o la junta donde nació. Una misma propuesta no se repite.
import type { AreaId, Decision } from '@jt/shared';

const MAX_TITULO = 120;

/** Sin mayúsculas, tildes, puntuación ni espacios de más: «¡Subir el precio!» = «subir el precio». */
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Identifica una propuesta por quién la hizo y qué dice. */
export const clavePropuesta = (autorId: string, texto: string) => `propuesta:${autorId}:${normalizar(texto)}`;

const recortar = (t: string, max: number) => (t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`);

/**
 * Las decisiones nuevas para las propuestas de un mensaje. No crea una que ya exista (con cualquier
 * estado: pendiente, resuelta, archivada o cerrada) ni repite una dentro del mismo mensaje.
 * `donde` dice dónde se propuso ("el chat" o "la junta «tema»").
 */
export function decisionesDePropuestas(
  propuestas: string[],
  autor: { id: string; nombre: string; areaId: AreaId },
  origen: NonNullable<Decision['origen']>,
  donde: string,
  existentes: Decision[],
  ahora: string,
  nuevoId: () => string,
): Decision[] {
  const vistas = new Set(existentes.map((d) => d.propuesta?.clave).filter(Boolean));
  const nuevas: Decision[] = [];
  for (const texto of propuestas) {
    const clave = clavePropuesta(autor.id, texto);
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    nuevas.push({
      id: nuevoId(),
      tipo: 'propuesta',
      estado: 'pendiente',
      prioridad: 'media',
      creada: ahora,
      areaOrigenId: autor.areaId,
      titulo: recortar(`Propuesta de ${autor.nombre}: ${texto}`, MAX_TITULO),
      contexto: `${autor.nombre} lo propuso en ${donde}. Necesita tu aprobación.`,
      opciones: [
        { id: 'crear_peticion', texto: 'Convertir en petición', accion: 'crear_peticion' },
        { id: 'archivar', texto: 'Archivar', accion: 'archivar' },
      ],
      propuesta: { clave, autorId: autor.id, texto },
      origen,
    });
  }
  return nuevas;
}
