// Menciones en el chat de la junta: "@Nombre" para hablarle solo a uno o a varios participantes, y
// las "Preguntas para Johan" que quedan respondidas o pendientes. Lo usan el servidor (a quién le
// toca responder) y la interfaz (resaltar y marcar respondidas), así los dos dicen lo mismo.
import type { Mensaje } from './modelo';
import { extraerMarcas } from './propuestas';

/** Sin mayúsculas ni tildes, con el mismo largo (las tildes van en el carácter). */
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const esLetra = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c);

/** Los participantes mencionados con "@Nombre", en el orden en que aparecen y sin repetir. */
export function mencionesDe(texto: string, participantes: { id: string; nombre: string }[]): string[] {
  const t = normalizar(texto);
  // El nombre más largo primero: "@Juan José" no es "@Juan".
  const nombres = participantes.map((p) => ({ id: p.id, nombre: normalizar(p.nombre) })).sort((a, b) => b.nombre.length - a.nombre.length);
  const menciones: string[] = [];
  for (let i = t.indexOf('@'); i >= 0; i = t.indexOf('@', i + 1)) {
    if (esLetra(t[i - 1])) continue;                       // un correo (johan@asley.com) no es mención
    const p = nombres.find((x) => t.startsWith(x.nombre, i + 1) && !esLetra(t[i + 1 + x.nombre.length]));
    if (p && !menciones.includes(p.id)) menciones.push(p.id);
  }
  return menciones;
}

/** Quiénes responden: los mencionados, en su orden; sin mención, todos los participantes. */
export function turnosDe(participantes: string[], menciones?: string[]): string[] {
  const mencionados = (menciones ?? []).filter((id, i, xs) => participantes.includes(id) && xs.indexOf(id) === i);
  return mencionados.length ? mencionados : participantes;
}

/**
 * Las "Preguntas para Johan" de una junta y si ya las respondió: con el botón Responder (su mensaje
 * apunta a la pregunta) o mencionando a quien la hizo en su siguiente mensaje.
 */
export function preguntasDeJunta(mensajes: Mensaje[]): { indice: number; autorId: string; texto: string; respondida: boolean }[] {
  const preguntas: { indice: number; autorId: string; texto: string; respondida: boolean }[] = [];
  mensajes.forEach((m, indice) => {
    if (m.rol !== 'coordinador' || !m.autorId) return;
    const autorId = m.autorId;
    const siguiente = mensajes.slice(indice + 1).find((x) => x.rol === 'gerente');
    const respondida = mensajes.some((x, j) => j > indice && x.rol === 'gerente' && x.respondeA === indice)
      || !!siguiente?.menciones?.includes(autorId);
    for (const texto of extraerMarcas(m.texto).preguntas) preguntas.push({ indice, autorId, texto, respondida });
  });
  return preguntas;
}
