// Qué acciones de la bandeja ya funcionan y en qué fase llegan las demás. Lo usan el despachador
// del servidor (rechaza las que no están conectadas) y las tarjetas (las muestran deshabilitadas
// con su fase), así los dos dicen lo mismo.
import type { AccionDecision, Decision, TipoDecision } from './modelo';

/** Un botón de una tarjeta de la bandeja. */
export type OpcionDecision = Decision['opciones'][number];

/** Acciones que ya ejecutan su caso de uso en el servidor. */
export const ACCIONES_CONECTADAS: readonly AccionDecision[] = [
  'archivar', 'atender', 'responder_brief', 'seguir_con_supuestos', 'cancelar_corrida',
  'aprobar_propuesta', 'rechazar_propuesta', 'crear_peticion',
];

/**
 * Los botones de la propuesta de un personaje. "Pedir a la oficina" abre Pedirle algo con su texto:
 * la propuesta se cierra cuando la petición se envía (el despachador recibe el id de la petición).
 */
export const OPCIONES_PROPUESTA: readonly OpcionDecision[] = [
  { id: 'aprobar', texto: 'Aprobar', accion: 'aprobar_propuesta' },
  { id: 'rechazar', texto: 'Rechazar', accion: 'rechazar_propuesta' },
  { id: 'crear_peticion', texto: 'Pedir a la oficina', accion: 'crear_peticion' },
];

/** Los botones de una propuesta de la tarjeta "Propuestas de la junta" (item:<id>:<acción>). */
export const opcionesItem = (itemId: string): OpcionDecision[] => [
  { id: `item:${itemId}:aprobar`, texto: 'Aprobar', accion: 'aprobar_propuesta' },
  { id: `item:${itemId}:rechazar`, texto: 'Rechazar', accion: 'rechazar_propuesta' },
  { id: `item:${itemId}:peticion`, texto: 'Pedir a la oficina', accion: 'crear_peticion' },
];

/**
 * Las opciones vigentes de una decisión. Las propuestas guardadas antes con "A petición" y
 * "Archivar" reciben los botones de ahora; las demás decisiones se quedan con las suyas.
 */
export function opcionesDecision(d: Decision): OpcionDecision[] {
  if (d.tipo !== 'propuesta') return d.opciones;
  if (d.items) return [{ id: 'archivar', texto: 'Archivar todas', accion: 'archivar' }, ...d.items.flatMap((i) => opcionesItem(i.id))];
  return [...OPCIONES_PROPUESTA];
}

/** Una acción que todavía no se puede ejecutar: por qué y, si tiene una, la fase en que llega. */
export interface AccionPendiente {
  fase?: number;
  motivo: string;
}

const SIN_CONECTAR: AccionPendiente = { motivo: 'Esta acción todavía no está conectada.' };

/**
 * Por qué una acción todavía no funciona, o null si ya funciona. Las de los hallazgos llegan con
 * Auditoría y Sentry (fase 13); las del carril Campaña esperan porque Johan lo dejó en pausa; las
 * demás no tienen fase: solo "todavía no está conectada".
 */
export function accionPendiente(tipo: TipoDecision, accion: AccionDecision): AccionPendiente | null {
  if (ACCIONES_CONECTADAS.includes(accion)) return null;
  // Fusionar un PR usa el token de escritura de los agentes (fase 11, parte 2).
  // Reintentar un paso agotado también mueve la corrida.
  if ((tipo === 'revisar_pr' || tipo === 'reintentos_agotados') && accion === 'aprobar_paso') return null;
  // Aprobar la spec (o pedir cambios con una instrucción) mueve la corrida de Nueva función (parte 3).
  if (tipo === 'aprobar_spec' && (accion === 'aprobar_paso' || accion === 'pedir_cambios')) return null;
  if (tipo === 'hallazgo' || accion === 'abrir_correccion' || accion === 'descartar_hallazgo') {
    return { fase: 13, motivo: 'Los hallazgos llegan con Auditoría y Sentry en la fase 13.' };
  }
  if (tipo === 'aprobar_campana') return { motivo: 'El carril Campaña está en pausa por decisión de Johan.' };
  return SIN_CONECTAR;
}
