// Rutas de los carriles: los repositorios para elegir en "Pedirle algo", recibir una petición y
// las acciones del brief de Juan (responder, seguir con los supuestos o enviar el brief revisado).
// Todas exigen la sesión (lo revisa el servidor).
import type { FastifyInstance } from 'fastify';
import { esquemaAccionBrief, esquemaPeticion, type CuerpoAccionBrief, type Corrida, type Peticion } from '@jt/shared';
import { ErrorCarriles, type PedidoOficina } from '../../../application/carriles/carriles';

export interface RutasCarriles {
  repos(): string[];
  recibir(pedido: PedidoOficina): { peticion: Peticion; corrida: Corrida };
  accionBrief(peticionId: string, accion: CuerpoAccionBrief): Peticion;
}

export function registrarRutasCarriles(api: FastifyInstance, carriles: RutasCarriles) {
  api.get('/api/repos', async () => ({ repos: carriles.repos() }));

  api.post('/api/peticiones', async (req, reply) => {
    const cuerpo = esquemaPeticion.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'Escribe qué necesitas (hasta 4000 caracteres).' });
    try {
      return reply.code(201).send(carriles.recibir(cuerpo.data));
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });

  api.post<{ Params: { id: string } }>('/api/peticiones/:id/brief', async (req, reply) => {
    const cuerpo = esquemaAccionBrief.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'La acción del brief no es válida.' });
    try {
      return { peticion: carriles.accionBrief(req.params.id, cuerpo.data) };
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });
}
