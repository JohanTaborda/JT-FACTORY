// Esquemas Zod de lo que el cliente envía al servidor por HTTP. El servidor valida cada cuerpo
// con ellos antes de usarlo.
import { z } from 'zod';

export const esquemaLogin = z.object({
  contrasena: z.string().min(1).max(200),
});

export const esquemaResolverDecision = z.object({
  opcionId: z.string().min(1).max(100),
  instruccion: z.string().max(4000).optional(),
});

/** Mensaje de Johan a un personaje o a la junta. */
export const esquemaMensajeChat = z.object({
  texto: z.string().trim().min(1).max(4000),
});

/** Mensaje de Johan a la junta; con `aclaraciones` (encendidas por defecto) sigue la ronda entre áreas. */
export const esquemaMensajeJunta = esquemaMensajeChat.extend({
  aclaraciones: z.boolean().default(true),
  /** Índice del mensaje con la "Pregunta para Johan" que este mensaje responde (botón Responder). */
  respondeA: z.number().int().min(0).optional(),
});

/** Opinión formal sobre una idea (si no viene, se evalúa lo último de la conversación). */
export const esquemaPedirOpinion = z.object({
  idea: z.string().trim().max(4000).optional(),
  /** Desde una tarjeta de la bandeja: la idea es la tarjeta y `idea` es un matiz opcional. */
  decisionId: z.string().min(1).max(100).optional(),
});

export const esquemaConvocarJunta = z.object({
  participantes: z.array(z.string().min(1).max(40)).min(1).max(9),
  tema: z.string().trim().max(300).optional(),
});

/** Un repositorio de GitHub como dueño/nombre. */
const REPO = /^(?:[A-Za-z0-9-]+\/[A-Za-z0-9._-]+|local:[a-z0-9-]{1,48})$/;

/**
 * "Pedirle algo a la oficina" (POST /api/peticiones). Sin `carrilId`, Juan elige el carril. Los
 * adjuntos se suben antes (POST /api/adjuntos) y van por su id; el ZIP llega en la parte 5c.
 */
export const esquemaPeticion = z.object({
  texto: z.string().trim().min(1).max(4000),
  modo: z.enum(['nuevo', 'ajuste']),
  carrilId: z.enum(['nueva_funcion', 'ajuste', 'correccion', 'investigar', 'campana']).optional(),
  repo: z.string().regex(REPO, 'El repositorio va como dueño/nombre.').optional(),
  revisar: z.boolean().default(false),
  /** Los ids de los adjuntos que ya se subieron (POST /api/adjuntos). */
  adjuntos: z.array(z.string().regex(/^a-[a-z0-9]{16}$/)).max(5).optional(),
  /** El ZIP del proyecto, subido antes (POST /api/zip). */
  zip: z.string().regex(/^a-[a-z0-9]{16}$/).optional(),
});

/**
 * Lo que hace Johan con el brief de Juan (POST /api/peticiones/:id/brief): responder sus preguntas,
 * seguir con los supuestos o enviar el brief que revisó.
 */
/** Los pasos opcionales que Johan dejó marcados en el brief (sin esto, queda la ruta de Juan). */
const opcionales = z.array(z.string().trim().min(1).max(40)).max(20).optional();

export const esquemaAccionBrief = z.discriminatedUnion('accion', [
  z.object({ accion: z.literal('responder'), respuestas: z.array(z.string().trim().max(2000)).min(1).max(3), opcionales }),
  z.object({ accion: z.literal('supuestos'), opcionales }),
  z.object({ accion: z.literal('enviar'), prompt: z.string().trim().min(1).max(30_000), opcionales }),
]);

export type CuerpoPeticion = z.infer<typeof esquemaPeticion>;
export type CuerpoAccionBrief = z.infer<typeof esquemaAccionBrief>;
export type CuerpoLogin = z.infer<typeof esquemaLogin>;
export type CuerpoResolverDecision = z.infer<typeof esquemaResolverDecision>;
