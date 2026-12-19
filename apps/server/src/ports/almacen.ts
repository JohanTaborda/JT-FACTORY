// Puerto de almacenamiento: guardar y leer el estado de la fábrica. Es síncrono, como SQLite:
// cada evento se procesa entero (leer, decidir y guardar) sin mezclarse con otro.
import type { Conversacion, Corrida, Decision, Hallazgo, IssueSentry, Junta, LineaActividad, Memoria, Peticion, PullRequest } from '@jt/shared';
import type { RegistroConsumo } from '../domain/ia/consumo';

export interface EventoGuardado {
  tipo: string;                 // ej. 'github.pr', 'decision.resuelta'
  payload: unknown;
  fecha: string;
}

/** Una conversación como se guarda: abierta mientras Johan habla; al cerrarla queda como memoria. */
export interface ConversacionGuardada extends Conversacion {
  estado: 'abierta' | 'cerrada';
  /** Resumen de los mensajes que ya no viajan en el historial corto. */
  resumenAnterior?: string;
  /** Cuántos de los primeros mensajes cubre ese resumen. */
  resumidoHasta: number;
  actualizada: string;
}

export interface CambiosAlmacen {
  prs?: PullRequest[];
  decisiones?: Decision[];
  actividad?: LineaActividad[];
  eventos?: EventoGuardado[];
  conversaciones?: ConversacionGuardada[];
  memorias?: Memoria[];
  juntas?: Junta[];
  consumo?: RegistroConsumo[];
  peticiones?: Peticion[];
  corridas?: Corrida[];
  hallazgos?: Hallazgo[];
  issues?: IssueSentry[];
  /** Ajustes del servidor por clave (por ejemplo, la última verificación de Claude). */
  ajustes?: Record<string, unknown>;
  /**
   * Lo que se borra: juntas y memorias por id (una junta eliminada y las memorias que dejó) y PRs
   * por repositorio y número (los abiertos de un repositorio que salió del seguimiento). Las
   * decisiones que citan un PR borrado no cambian: guardan su título y su enlace.
   */
  borrar?: { juntas?: string[]; memorias?: string[]; prs?: { repo: string; numero: number }[] };
}

export interface Almacen {
  leerPrs(): PullRequest[];
  leerDecisiones(): Decision[];
  /** Últimas líneas de Actividad, de la más reciente a la más vieja. */
  leerActividad(limite: number): LineaActividad[];
  /** Decisiones que salieron de la bandeja (resueltas, archivadas y cerradas), la más reciente primero. */
  leerHistorial(limite: number): Decision[];
  /** La conversación abierta con un personaje, si hay. */
  leerConversacion(personajeId: string): ConversacionGuardada | null;
  leerConversacionesAbiertas(): ConversacionGuardada[];
  /** Una conversación por su id, abierta o cerrada. */
  leerConversacionPorId(id: string): ConversacionGuardada | null;
  leerMemorias(personajeId: string): Memoria[];
  leerJunta(id: string): Junta | null;
  /** La junta que no ha terminado, si hay (solo hay una a la vez). */
  leerJuntaActiva(): Junta | null;
  /** Las juntas terminadas, la más reciente primero (historial de juntas). */
  leerJuntas(limite: number): Junta[];
  /** Las llamadas a Claude desde una fecha (Bogotá). */
  leerConsumo(desde: string): RegistroConsumo[];
  leerAjuste<T>(clave: string): T | null;
  /** Peticiones a la oficina, la más reciente primero. */
  leerPeticiones(limite: number): Peticion[];
  leerPeticion(id: string): Peticion | null;
  /** Corridas abiertas (en cola, en curso o esperando a Johan) y las últimas cerradas. */
  leerCorridas(limiteCerradas: number): Corrida[];
  /** Todos los hallazgos, del más reciente al más viejo. */
  leerHallazgos(): Hallazgo[];
  /** Los issues de Sentry que la fábrica conoce. */
  leerIssues(): IssueSentry[];
  /** Hace una consulta mínima; lanza un error si la base no contesta (para /salud). */
  comprobar(): void;
  /** Guarda todo en una sola transacción: o entra completo o no entra. */
  guardar(cambios: CambiosAlmacen): void;
}
