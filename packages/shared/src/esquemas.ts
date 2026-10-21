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

export type CuerpoLogin = z.infer<typeof esquemaLogin>;
export type CuerpoResolverDecision = z.infer<typeof esquemaResolverDecision>;
