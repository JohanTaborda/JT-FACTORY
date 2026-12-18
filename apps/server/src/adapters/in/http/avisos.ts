// Rutas de los avisos al celular: la clave pública para suscribirse, suscribir y quitar.
// Exigen la sesión (lo revisa el servidor).
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { SuscripcionPush } from '../../../ports/avisos';

export interface RutasAvisos {
  clavePublica(): string;
  suscribir(s: SuscripcionPush): void;
  quitar(endpoint: string): void;
}

const endpoint = z.string().max(1024).url().refine((u) => u.startsWith('https://'), 'El endpoint va por https.');
const clave = z.string().min(1).max(256);
const esquemaSuscripcion = z.object({ endpoint, keys: z.object({ p256dh: clave, auth: clave }) });

export function registrarRutasAvisos(api: FastifyInstance, avisos: RutasAvisos) {
  api.get('/api/avisos/clave', async () => ({ clave: avisos.clavePublica() }));

  api.post('/api/avisos/suscripcion', async (req, reply) => {
    const cuerpo = esquemaSuscripcion.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'La suscripción no es válida.' });
    avisos.suscribir({ endpoint: cuerpo.data.endpoint, keys: cuerpo.data.keys });
    return reply.code(204).send();
  });

  api.delete('/api/avisos/suscripcion', async (req, reply) => {
    const cuerpo = z.object({ endpoint }).safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'Falta el endpoint.' });
    avisos.quitar(cuerpo.data.endpoint);
    return reply.code(204).send();
  });
}
