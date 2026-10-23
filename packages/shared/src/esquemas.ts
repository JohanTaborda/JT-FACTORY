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

export type CuerpoLogin = z.infer<typeof esquemaLogin>;
export type CuerpoResolverDecision = z.infer<typeof esquemaResolverDecision>;
