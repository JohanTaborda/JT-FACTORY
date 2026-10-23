// Tipos y esquemas de la IA de la oficina (sección "Coordinadores con IA" y "Modelos y consumo"):
// modelo y esfuerzo por uso (data/modelos.json), presupuestos de tokens, consumo del plan y las
// respuestas estructuradas que se validan con Zod.
import { z } from 'zod';

/** Esfuerzo del Agent SDK (opción effort). */
export type EsfuerzoIA = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Para qué se llama a Claude: decide el modelo, el esfuerzo y cómo se cuenta el consumo. */
export type UsoIA = 'conversacion' | 'junta' | 'opinion' | 'memoria' | 'bandeja' | 'verificacion';

export interface ModeloUso {
  /** Identificador exacto, nunca un alias (por ejemplo, claude-sonnet-5-5). */
  modelo: string;
  esfuerzo: EsfuerzoIA;
  /** Cadena de respaldo (fallbackModel) si el modelo llega a su límite. */
  respaldo?: string[];
}

/** Tokens objetivo de cada parte de una llamada (tabla de "Modelos y consumo"). Son máximos. */
export interface PresupuestoTokens {
  sistema: number;
  fabrica: number;
  memorias: number;
  maxMemorias: number;
  historial: number;
  maxMensajes: number;
  respuesta: number;
}

/** data/modelos.json */
export interface ConfigModelos {
  usos: Record<UsoIA, ModeloUso>;
  presupuesto: PresupuestoTokens;
}

/**
 * Consumo de la semana: los tokens que reporta cada llamada de la fábrica (entrada, salida y
 * escritura de caché) frente al tope de data/alertas.json. No es lo que queda del plan: Claude no
 * lo informa. Las lecturas de caché se muestran aparte y no cuentan para el tope.
 */
export interface ConsumoPlan {
  /** Lunes de la semana (AAAA-MM-DDT00:00, Bogotá). */
  semana: string;
  tope: number;
  usados: number;
  /** 0 a 100 o más. */
  porcentaje: number;
  cacheLectura: number;
  porUso: Partial<Record<UsoIA, number>>;
  /** Por personaje (id); las llamadas sin personaje van en "fabrica". */
  porPersonaje: Record<string, number>;
  /** Al 100 % los carriles quedan en pausa (llegan en la fase 11); el chat sigue. */
  carrilesEnPausa: boolean;
}

/** Opinión formal (sección "Opinión formal"): siempre con al menos un riesgo. */
export const esquemaOpinionFormal = z.object({
  veredicto: z.enum(['buena', 'dudosa', 'mala']),
  razones: z.array(z.string().min(1)).min(1),
  riesgos: z.array(z.string().min(1)).min(1),
  recomendacion: z.string().min(1),
});

/** Resumen de una conversación al cerrarla: 2 o 3 frases y los hechos clave. */
export const esquemaResumenConversacion = z.object({
  resumen: z.string().min(1),
  hechos: z.array(z.string().min(1)).max(5),
  importancia: z.number().int().min(1).max(5),
});

export type ResumenConversacion = z.infer<typeof esquemaResumenConversacion>;

/**
 * Resumen de una junta como lo devuelve Haiku: el tema, lo que aportó cada área (por su id),
 * los acuerdos y las decisiones pendientes. Los participantes los pone la fábrica, no la IA.
 */
export const esquemaResumenJunta = z.object({
  tema: z.string().min(1),
  aportes: z.array(z.object({ areaId: z.string().min(1), aporte: z.string().min(1) })).min(1),
  acuerdos: z.array(z.string().min(1)).max(8),
  pendientes: z.array(z.string().min(1)).max(8),
});

export type ResumenJuntaIA = z.infer<typeof esquemaResumenJunta>;
