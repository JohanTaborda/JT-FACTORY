// Mientras este navegador recibe la ronda de una junta por SSE, ese flujo manda: las copias de la
// junta que llegan por WebSocket se guardan aparte y se aplican al terminar. Así las aclaraciones
// se muestran a su ritmo ("Nombre está escribiendo…" antes de cada pregunta y de cada respuesta).
import type { Junta } from '@jt/shared';

export const juntaEnVivo: { id: string | null; ultima: Junta | null } = { id: null, ultima: null };
