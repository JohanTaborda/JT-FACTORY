// Rutas de la pantalla de Proyectos de Gerencia: la lista, traer un proyecto de GitHub y abrir o
// cerrar la vista previa. Todas exigen la sesión (lo revisa el servidor).
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { EstadoVistaPrevia, ProyectoLocal } from '@jt/shared';
import { ErrorProyectos } from '../../../application/proyectos';

export interface RutasProyectos {
  listar(): Promise<{ proyectos: ProyectoLocal[]; vista: EstadoVistaPrevia }>;
  traer(repo: string): Promise<ProyectoLocal>;
  abrir(id: string): Promise<EstadoVistaPrevia>;
  cerrar(): Promise<EstadoVistaPrevia>;
}

/** "p:dueño/nombre" o "c:c-<n>": nada de rutas ni caracteres raros. */
const esquemaAbrir = z.object({ id: z.string().regex(/^(p:[\w.-]+\/[\w.-]+|c:c-\d{1,6})$/) });
const esquemaTraer = z.object({ repo: z.string().regex(/^(?:[\w.-]+\/[\w.-]+|local:[a-z0-9-]{1,48})$/) });

export function registrarRutasProyectos(api: FastifyInstance, proyectos: RutasProyectos) {
  /** Ejecuta una acción y traduce los errores conocidos a su código HTTP. */
  const intentar = async <T>(reply: { code: (n: number) => { send: (b: unknown) => unknown } }, f: () => Promise<T>) => {
    try {
      return await f();
    } catch (e) {
      if (e instanceof ErrorProyectos) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  };

  api.get('/api/proyectos', async () => proyectos.listar());

  api.post('/api/proyectos/traer', async (req, reply) => {
    const cuerpo = esquemaTraer.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'El repositorio va como dueño/nombre.' });
    return intentar(reply, async () => ({ proyecto: await proyectos.traer(cuerpo.data.repo) }));
  });

  api.post('/api/vista-previa', async (req, reply) => {
    const cuerpo = esquemaAbrir.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'Ese proyecto no existe.' });
    return intentar(reply, async () => ({ vista: await proyectos.abrir(cuerpo.data.id) }));
  });

  api.delete('/api/vista-previa', async () => ({ vista: await proyectos.cerrar() }));
}
