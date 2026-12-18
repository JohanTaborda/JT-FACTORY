// Qué acciones de la bandeja ya funcionan y en qué fase llegan las demás. Lo usan el despachador
// del servidor (rechaza las que no están conectadas) y las tarjetas (las muestran deshabilitadas
// con su fase), así los dos dicen lo mismo.
import type { AccionDecision, TipoDecision } from './modelo';

/** Acciones que ya ejecutan su caso de uso en el servidor. */
export const ACCIONES_CONECTADAS: readonly AccionDecision[] = ['archivar', 'atender', 'responder_brief', 'seguir_con_supuestos', 'cancelar_corrida'];

/** Una acción que todavía no se puede ejecutar: la fase en que llega y por qué. */
export interface AccionPendiente {
  fase: number;
  motivo: string;
}

/**
 * Fase en que llega una acción, o null si ya funciona. Fusionar un PR usa el token con permisos de
 * escritura de los agentes (fase 11); las acciones de los hallazgos llegan con Auditoría y Sentry
 * (fase 13); el resto mueve corridas y peticiones, que llegan con los carriles (fase 11).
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
  return { fase: 11, motivo: 'Esta acción mueve corridas y peticiones, que llegan con los carriles en la fase 11.' };
}
