// Puerto de IA: una llamada a Claude con un prompt de sistema propio, sin herramientas y en un solo
// turno (chat, juntas, opinión, memoria). El adaptador usa el Claude Agent SDK con el token del
// plan; las pruebas usan un doble, así nunca gastan el plan ni necesitan el token.
import type { ModeloUso, UsoIA } from '@jt/shared';

export interface LlamadaIA {
  uso: UsoIA;
  /** Quién habla (para el consumo por personaje); sin personaje, la llamada es de la fábrica. */
  personajeId?: string;
  /** Modelo, esfuerzo y respaldo de data/modelos.json. */
  modelo: ModeloUso;
  sistema: string;
  mensaje: string;
}

/** Tokens que reportó el SDK para un modelo en una llamada. */
export interface ConsumoModelo {
  modelo: string;
  entrada: number;
  salida: number;
  cacheEscritura: number;
  cacheLectura: number;
}

export interface RespuestaIA {
  texto: string;
  /** Uno por modelo usado (si hubo respaldo, más de uno). */
  consumo: ConsumoModelo[];
}

/** Claude rechazó el token del plan. Cualquier otro error (red, límite) no es del token. */
export class ErrorAccesoIA extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorAccesoIA';
  }
}

export interface PuertoIA {
  /** Responde; si llega `alFragmento`, entrega el texto por partes a medida que se genera. */
  responder(llamada: LlamadaIA, alFragmento?: (texto: string) => void): Promise<RespuestaIA>;
  /** Huella del token (nunca el token): sirve para saber si cambió. */
  huella(): string;
}
