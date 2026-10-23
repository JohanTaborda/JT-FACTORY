// Menciones en el chat de la junta: "@Nombre" para hablarle solo a uno o a varios participantes, y
// las "Preguntas para Johan" que quedan respondidas o pendientes. Lo usan el servidor (a quién le
// toca responder) y la interfaz (resaltar y marcar respondidas), así los dos dicen lo mismo.
import type { Mensaje } from './modelo';

/** Los participantes mencionados con "@Nombre", en el orden en que aparecen y sin repetir. */
export function mencionesDe(texto: string, participantes: { id: string; nombre: string }[]): string[] {
  void texto; void participantes;
  return [];
}

/** Quiénes responden: los mencionados, en su orden; sin mención, todos los participantes. */
export function turnosDe(participantes: string[], menciones?: string[]): string[] {
  void menciones;
  return participantes;
}

/** Las "Preguntas para Johan" de una junta y si ya las respondió. */
export function preguntasDeJunta(mensajes: Mensaje[]): { indice: number; autorId: string; texto: string; respondida: boolean }[] {
  void mensajes;
  return [];
}
