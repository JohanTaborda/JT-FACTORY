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

/** Máximo de preguntas para Johan abiertas a la vez en una junta. */
export const MAX_PREGUNTAS_ABIERTAS = 2;

/** Palabras que no dicen de qué trata una pregunta. */
const VACIAS = new Set([
  'cual', 'cuales', 'como', 'cuando', 'donde', 'cuanto', 'cuantos', 'cuanta', 'cuantas', 'para', 'porque', 'esta', 'este', 'esto',
  'estos', 'estas', 'unos', 'unas', 'sobre', 'entre', 'desde', 'hasta', 'tenemos', 'hacemos', 'vamos', 'puede', 'podemos', 'debemos',
  'seria', 'queremos', 'johan', 'algo', 'todo', 'todos', 'nuestro', 'nuestra', 'pero', 'solo', 'mismo', 'tambien', 'entonces',
]);
const palabras = (t: string) => new Set(normalizar(t).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/)
  .map((w) => w.replace(/s$/, '')).filter((w) => w.length >= 4 && !VACIAS.has(w) && !VACIAS.has(`${w}s`)));

/**
 * Si dos preguntas tratan de lo mismo: comparten al menos 2 palabras que importan y esas palabras
 * son al menos `umbral` de la pregunta más corta. Con 0,7 se descarta al llegar; con 0,5 se
 * fusionan al terminar la junta.
 */
export function preguntaParecida(a: string, b: string, umbral = 0.7): boolean {
  const pa = palabras(a);
  const pb = palabras(b);
  const comunes = [...pa].filter((w) => pb.has(w)).length;
  return comunes >= 2 && comunes / Math.min(pa.size, pb.size) >= umbral;
}

/** El mensaje de Johan que responde la pregunta del mensaje `indice`: con el botón o mencionando a quien la hizo justo después. */
export function respuestaDePregunta(mensajes: Mensaje[], indice: number, autorId: string): number | null {
  const conBoton = mensajes.findIndex((x, j) => j > indice && x.rol === 'gerente' && x.respondeA === indice);
  if (conBoton >= 0) return conBoton;
  const siguiente = mensajes.findIndex((x, j) => j > indice && x.rol === 'gerente');
  return siguiente >= 0 && mensajes[siguiente].menciones?.includes(autorId) ? siguiente : null;
}

/**
 * Lo que solo Johan decide y nunca se supone: montos y presupuesto, gastos, fechas comprometidas
 * con clientes, alcance y qué clientes o personas participan.
 */
const RESERVADO = [
  /\b(presupuesto|montos?|gastos?|gastar|gastamos|invertir|inversion|costos?|precios?|usd|dolares|pesos)\b/,
  /\bcompromet/, /\bfecha\b.*\bclientes?\b/,
  /\balcance\b/,
  /\b(que|cuales|cuantos|cuantas) (clientes|personas|usuarios)\b/, /\bquienes\b/, /\bparticipan\b/,
];
export function temaReservado(texto: string): boolean {
  const t = normalizar(texto);
  return RESERVADO.some((r) => r.test(t));
}

export interface PreguntaDeJunta {
  indice: number;
  autorId: string;
  texto: string;
  respondida: boolean;
  estado: 'abierta' | 'respondida' | 'descartada';
  /** De lo que solo Johan decide: tiene prioridad dentro del tope de abiertas. */
  reservada?: boolean;
  /** Por qué no cuenta como pregunta: ya había 2 abiertas, se parece a una abierta o era la segunda del mensaje. */
  motivo?: 'tope' | 'repetida' | 'una_por_intervencion';
}

/**
 * Las "Preguntas para Johan" de una junta, en orden, con su estado. Cuenta una por intervención y
 * como máximo 2 abiertas a la vez; una parecida a otra abierta se descarta. Johan la responde con
 * el botón Responder o mencionando a quien la hizo en su siguiente mensaje.
 */
export function preguntasDeJunta(mensajes: Mensaje[]): PreguntaDeJunta[] {
  const preguntas: PreguntaDeJunta[] = [];
  const respuesta = new Map<PreguntaDeJunta, number | null>();
  // Abiertas cuando llega el mensaje `i`: aceptadas cuya respuesta aún no ha llegado.
  const abiertasEn = (i: number) => preguntas.filter((q) => q.estado !== 'descartada' && ((respuesta.get(q) ?? null) === null || respuesta.get(q)! > i));
  mensajes.forEach((m, indice) => {
    if (m.rol !== 'coordinador' || !m.autorId) return;
    const autorId = m.autorId;
    extraerMarcas(m.texto).preguntas.forEach((texto, k) => {
      const abiertas = abiertasEn(indice);
      const reservada = temaReservado(texto);
      // Lo reservado a Johan tiene prioridad: solo lo frenan otras 2 reservadas abiertas.
      const ocupadas = reservada ? abiertas.filter((q) => q.reservada).length : abiertas.length;
      const motivo = k > 0 ? 'una_por_intervencion' as const
        : abiertas.some((q) => preguntaParecida(q.texto, texto)) ? 'repetida' as const
        : ocupadas >= MAX_PREGUNTAS_ABIERTAS ? 'tope' as const
        : null;
      const marca = reservada ? { reservada: true } : {};
      if (motivo) { preguntas.push({ indice, autorId, texto, respondida: false, estado: 'descartada', motivo, ...marca }); return; }
      const r = respuestaDePregunta(mensajes, indice, autorId);
      const q: PreguntaDeJunta = { indice, autorId, texto, respondida: r !== null, estado: r !== null ? 'respondida' : 'abierta', ...marca };
      respuesta.set(q, r);
      preguntas.push(q);
    });
  });
  return preguntas;
}
