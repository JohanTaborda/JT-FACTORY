// Puerto de IA: una llamada a Claude con un prompt de sistema propio, sin herramientas y en un solo
// turno (chat, juntas, opinión, memoria), o un paso de carril con herramientas limitadas a su carpeta. El adaptador usa el Claude Agent SDK con el token del
// plan; las pruebas usan un doble, así nunca gastan el plan ni necesitan el token.
import type { ModeloUso, UsoIA } from '@jt/shared';

/** La herramienta de comandos de los pasos: corre en Docker, no en el PC (nunca Bash). */
export const HERRAMIENTA_EJECUTAR = 'mcp__fabrica__ejecutar';

/** La herramienta de solo lectura del chat y las juntas: el detalle de una corrida de la fábrica. */
export const HERRAMIENTA_CONSULTAR = 'mcp__fabrica__consultar_corrida';

export interface LlamadaIA {
  uso: UsoIA;
  /** Quién habla (para el consumo por personaje); sin personaje, la llamada es de la fábrica. */
  personajeId?: string;
  /** Modelo, esfuerzo y respaldo de data/modelos.json. */
  modelo: ModeloUso;
  sistema: string;
  mensaje: string;
  /**
   * Chat y juntas: la IA puede pedir el detalle de una corrida (resumen, brief, spec, diseño, plan o
   * PR) con la herramienta consultar_corrida. Solo lee; no cambia nada.
   */
  consultarCorrida?: (corridaId: string, parte: string) => Promise<string>;
  /**
   * Un paso de carril con herramientas (por ejemplo, Juan leyendo el repositorio): solo las
   * permitidas, solo dentro de `carpeta` y hasta `maxTurnos`. Sin esto, la llamada es un chat de un
   * turno sin herramientas.
   */
  herramientas?: {
    permitidas: string[];
    carpeta: string;
    maxTurnos: number;
    /**
     * Ejecuta un comando en el contenedor de la corrida (Docker) y devuelve su salida. Con esto el
     * paso tiene la herramienta "ejecutar" (`mcp__fabrica__ejecutar`) en lugar de Bash.
     */
    ejecutar?: (comando: string) => Promise<string>;
    /**
     * Servidores MCP externos del paso, por nombre (por ejemplo, stitch para Carolina). Sus
     * herramientas se llaman mcp__<nombre>__<herramienta> y también deben estar en permitidas.
     */
    mcp?: Record<string, { url: string; encabezados: Record<string, string> }>;
  };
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
