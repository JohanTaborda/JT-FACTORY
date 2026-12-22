// Tipos y esquemas de la IA de la oficina (sección "Coordinadores con IA" y "Modelos y consumo"):
// modelo y esfuerzo por uso (data/modelos.json), presupuestos de tokens, consumo del plan y las
// respuestas estructuradas que se validan con Zod.
import { z } from 'zod';

/** Esfuerzo del Agent SDK (opción effort). */
export type EsfuerzoIA = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** Para qué se llama a Claude: decide el modelo, el esfuerzo y cómo se cuenta el consumo. */
export type UsoIA = 'conversacion' | 'junta' | 'opinion' | 'memoria' | 'bandeja' | 'verificacion' | 'brief'
  | 'spec' | 'implementacion' | 'escalado' | 'revision' | 'suite' | 'pr' | 'aporte'
  | 'diseno' | 'pruebas' | 'plan' | 'seguridad' | 'hallazgo' | 'auditoria' | 'diagnostico';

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
  /** <tu_trabajo>: las corridas del personaje y su área (por defecto 1.500). */
  trabajo?: number;
}

/** Aclaraciones entre áreas en una junta (entrada `junta` de data/modelos.json). */
export interface ConfigAclaraciones {
  /** Máximo de preguntas por ronda en toda la junta. */
  maxPorRonda: number;
  /** Modelo de la revisión (Sonnet 5.5, esfuerzo bajo, salida corta). */
  revision: ModeloUso;
}

/** data/modelos.json */
export interface ConfigModelos {
  usos: Record<UsoIA, ModeloUso> & {
    /** El historial de un turno de junta tiene su propio tope (el chat individual sigue con presupuesto.historial). */
    junta: ModeloUso & { historialMaxTokens: number; aclaraciones: ConfigAclaraciones };
  };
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
  /** Tokens por día de la semana, de lunes [0] a domingo [6]. */
  porDia: number[];
  /** Al 100 % los carriles quedan en pausa hasta el lunes; el chat sigue. */
  carrilesEnPausa: boolean;
}

/** Marcas del chat que no van dentro de una opinión formal. */
const MARCAS_DE_CHAT = /(^|\n)\s*[*_]*\s*(supuesto|propuesta|pregunta\s+para\s+johan)\s*[*_]*\s*:/i;
const sinMarcas = (t: string) => !MARCAS_DE_CHAT.test(t);
/** Una frase: no empieza otra después de un punto. */
const unaFrase = (t: string) => !/[.!?]\s+[A-ZÁÉÍÓÚÑ¿¡]/.test(t);
const frase = z.string().trim().min(1).max(220)
  .refine(sinMarcas, 'sin marcas de chat (SUPUESTO, PROPUESTA, PREGUNTA PARA JOHAN)')
  .refine(unaFrase, 'una sola frase');

/**
 * Opinión formal (sección "Opinión formal"): breve, con al menos un riesgo, como máximo 3 razones
 * y 3 riesgos de una frase y una recomendación corta, sin marcas de chat. Si Johan agregó un
 * matiz, la respuesta va en `respuestaAlMatiz`; los supuestos, en su propio campo.
 */
export const esquemaOpinionFormal = z.object({
  veredicto: z.enum(['buena', 'dudosa', 'mala']),
  razones: z.array(frase).min(1).max(3),
  riesgos: z.array(frase).min(1).max(3),
  recomendacion: z.string().trim().min(1).max(300).refine(sinMarcas, 'sin marcas de chat'),
  respuestaAlMatiz: z.string().trim().min(1).max(600).refine(sinMarcas, 'sin marcas de chat').optional(),
  supuestos: z.array(frase).max(3).optional(),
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
  /** Las propuestas de la junta, con las parecidas fusionadas y quién aportó cada matiz. */
  propuestas: z.array(z.object({
    texto: z.string().min(1),
    autores: z.array(z.string().min(1)).min(1),
    matices: z.array(z.object({ personajeId: z.string().min(1), matiz: z.string().min(1) })).default([]),
  })).default([]),
  /** Los supuestos de la junta, cada uno resumido en una sola línea. */
  supuestos: z.array(z.object({ autorId: z.string().min(1), texto: z.string().min(1) })).default([]),
});

export type ResumenJuntaIA = z.infer<typeof esquemaResumenJunta>;

/**
 * Revisión de un participante en la ronda de aclaraciones: lo esperado casi siempre es pregunta
 * nula. `impacto` va de 1 a 5 (4 o más es alto); `cita` es lo que dijo el otro, palabra por palabra.
 */
export const esquemaRevisionAclaracion = z.object({
  pregunta: z.string().trim().nullish(),
  para: z.string().trim().nullish(),
  cita: z.string().trim().nullish(),
  impacto: z.number().int().min(1).max(5).nullish(),
  motivo: z.string().trim().nullish(),
});

export type RevisionAclaracion = z.infer<typeof esquemaRevisionAclaracion>;

/**
 * "Pedir que revise": cada propuesta, revisada con el supuesto corregido. Si cambia, el texto
 * completo (una propuesta puede ser larga: sus condiciones no se recortan); si no, el motivo.
 */
export const esquemaRevisionPropuestas = z.object({
  propuestas: z.array(z.object({
    id: z.string().min(1),
    cambia: z.boolean().optional(),
    texto: z.string().trim().min(1).max(2000).optional(),
    motivo: z.string().trim().min(1).max(300).optional(),
  }).refine((p) => (p.cambia === false ? !!p.motivo : !!p.texto), 'si cambia, "texto" completo; si no, "motivo" en una frase')).min(1),
});

/**
 * Lo que devuelve Juan al armar el brief (sección "El brief de Juan"): el carril y el área con su
 * motivo, la ruta, los supuestos, hasta 3 preguntas para Johan y el brief completo con sus etiquetas.
 */
export const esquemaBriefIA = z.object({
  carrilId: z.enum(['nueva_funcion', 'ajuste', 'correccion', 'investigar', 'campana']),
  areaId: z.enum(['gerencia', 'producto', 'desarrollo', 'qa', 'auditoria', 'devsecops', 'revops', 'administracion']),
  motivo: z.string().trim().min(1).max(400),
  ruta: z.array(z.object({
    pasoId: z.string().min(1),
    origen: z.enum(['base', 'agregado', 'quitado']),
    motivo: z.string().trim().max(400).nullish(),
  })).default([]),
  supuestos: z.array(z.string().trim().min(1).max(600)).max(10).default([]),
  preguntas: z.array(z.string().trim().min(1).max(600)).max(3).default([]),
  prompt: z.string().trim().min(40).max(30_000),
});

export type BriefIA = z.infer<typeof esquemaBriefIA>;

// Respuestas de los pasos de un carril (fase 11, parte 2). Cada agente termina con un JSON.

/** Spec de Tiffanni: la spec en Markdown y quién de Desarrollo implementa. */
export const esquemaSpecIA = z.object({
  spec: z.string().trim().min(40).max(30_000),
  especialista: z.enum(['camila', 'johnatan', 'andres']),
  resumen: z.string().trim().min(1).max(400),
});

const especialistaIA = z.enum(['camila', 'johnatan', 'andres']);
const hallazgoIA = {
  titulo: z.string().trim().min(1).max(140),
  detalle: z.string().trim().min(40).max(8000),
  archivo: z.string().trim().min(1).max(300).optional(),
  linea: z.number().int().min(1).optional(),
  especialista: especialistaIA,
};

/** La revisión semanal de Martín: los problemas que encontró en lo que cambió (máximo 20). */
export const esquemaAuditoriaIA = z.object({
  hallazgos: z.array(z.object({ severidad: z.enum(['baja', 'media', 'alta', 'critica']), ...hallazgoIA })).max(20),
  resumen: z.string().trim().min(1).max(400),
});
export type AuditoriaIA = z.infer<typeof esquemaAuditoriaIA>;

/** Un issue de Sentry sobre el umbral, convertido por Martín en hallazgo: nunca de severidad baja. */
export const esquemaHallazgoSentryIA = z.object({ severidad: z.enum(['media', 'alta', 'critica']), ...hallazgoIA });
export type HallazgoSentryIA = z.infer<typeof esquemaHallazgoSentryIA>;

/** Configuración de la revisión semanal (data/auditoria.json). */
export interface ConfigAuditoria {
  intervaloDias: number;
  ventanaPrimeraDias: number;
  maxTokensRepo: number;
}

/** Implementación (la prueba primero o el código): qué hizo. */
export const esquemaImplIA = z.object({
  resumen: z.string().trim().min(1).max(600),
});

/** Revisión de código de Asley. */
export const esquemaRevisionIA = z.object({
  aprobado: z.boolean(),
  comentarios: z.string().trim().max(4000).default(''),
  resumen: z.string().trim().min(1).max(600),
});

/** Suite de Brayan: la revisión exploratoria sobre lo que las pruebas no cubren. */
export const esquemaSuiteIA = z.object({
  verde: z.boolean(),
  resumen: z.string().trim().min(1).max(600),
  observaciones: z.string().trim().max(4000).default(''),
  /** El problema está en las pruebas de aceptación de Brayan (Desarrollo no puede tocarlas): él las corrige. */
  enPruebas: z.boolean().default(false),
});

/**
 * Diagnóstico de Calidad cuando una corrida se traba: a quién va (un paso de la ruta, "pruebas" si
 * Brayan debe corregir sus pruebas, o "johan" si nadie del equipo puede arreglarlo) y qué debe hacer.
 */
export const esquemaDiagnosticoIA = z.object({
  responsable: z.string().trim().min(1).max(80),
  /** Con responsable "autorizacion": el paso que la regla traba y los archivos que necesita cambiar. */
  paso: z.string().trim().max(80).optional(),
  archivos: z.array(z.string().trim().max(200)).max(20).optional(),
  instrucciones: z.string().trim().max(4000).default(''),
  resumen: z.string().trim().min(1).max(600),
});

/** PR de Luisa: título (Conventional Commits) y resumen para la descripción. */
export const esquemaPrIA = z.object({
  titulo: z.string().trim().min(5).max(72),
  resumen: z.string().trim().min(1).max(6000),
});

/** Aporte de un paso consultivo o técnico opcional (voz del cliente, legal, diseño, datos…). */
export const esquemaAporteIA = z.object({
  resumen: z.string().trim().min(1).max(600),
  aporte: z.string().trim().min(1).max(10_000),
});

// Pasos de Nueva función (fase 11, parte 3).

/** Diseño de Carolina: la descripción en Markdown y las pantallas que generó en Stitch. */
export const esquemaDisenoIA = z.object({
  diseno: z.string().trim().min(40).max(30_000),
  pantallas: z.array(z.object({
    titulo: z.string().trim().min(1).max(120),
    pantalla: z.string().trim().regex(/^projects\/[^/]+\/screens\/[^/]+$/, 'el nombre completo de la pantalla: projects/<p>/screens/<s>'),
  })).default([]),
  resumen: z.string().trim().min(1).max(400),
});

/** Plan técnico de Asley: cómo se construye y quién de Desarrollo trabaja (en este orden: datos, backend, frontend). */
export const esquemaPlanIA = z.object({
  plan: z.string().trim().min(40).max(30_000),
  especialistas: z.array(z.enum(['andres', 'johnatan', 'camila'])).min(1).max(3),
  resumen: z.string().trim().min(1).max(400),
});

/** Revisión de seguridad de Samuel: si encuentra algo, vuelve a Desarrollo con sus hallazgos. */
export const esquemaSeguridadIA = z.object({
  aprobado: z.boolean(),
  hallazgos: z.string().trim().max(6000).default(''),
  resumen: z.string().trim().min(1).max(600),
});
