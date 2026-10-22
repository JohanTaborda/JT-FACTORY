// Puerto de almacenamiento: guardar y leer el estado de la fábrica. Es síncrono, como SQLite:
// cada evento se procesa entero (leer, decidir y guardar) sin mezclarse con otro.
import type { Decision, LineaActividad, PullRequest } from '@jt/shared';

export interface EventoGuardado {
  tipo: string;                 // ej. 'github.pr', 'decision.resuelta'
  payload: unknown;
  fecha: string;
}

export interface CambiosAlmacen {
  prs?: PullRequest[];
  decisiones?: Decision[];
  actividad?: LineaActividad[];
  eventos?: EventoGuardado[];
}

export interface Almacen {
  leerPrs(): PullRequest[];
  leerDecisiones(): Decision[];
  /** Últimas líneas de Actividad, de la más reciente a la más vieja. */
  leerActividad(limite: number): LineaActividad[];
  /** Decisiones que salieron de la bandeja (resueltas, archivadas y cerradas), la más reciente primero. */
  leerHistorial(limite: number): Decision[];
  /** Guarda todo en una sola transacción: o entra completo o no entra. */
  guardar(cambios: CambiosAlmacen): void;
}
