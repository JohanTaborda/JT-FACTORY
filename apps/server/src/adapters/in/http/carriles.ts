// Rutas de los carriles: los repositorios para elegir en "Pedirle algo", recibir una petición, las
// acciones del brief de Juan (responder, seguir con los supuestos o enviar el brief revisado) y las
// imágenes del diseño de Carolina.
// Todas exigen la sesión (lo revisa el servidor).
import type { FastifyInstance } from 'fastify';
import { esquemaAccionBrief, esquemaPeticion, type CuerpoAccionBrief, type Corrida, type Peticion } from '@jt/shared';
import { ErrorCarriles, type PedidoOficina } from '../../../application/carriles/carriles';

export interface RutasCarriles {
  repos(): string[];
  recibir(pedido: PedidoOficina): { peticion: Peticion; corrida: Corrida };
  accionBrief(peticionId: string, accion: CuerpoAccionBrief): Peticion;
  /** Una imagen del diseño de Carolina (pantalla-<n>.png); null si no existe. */
  pantalla(corridaId: string, archivo: string): Promise<Uint8Array | null>;
}

const PANTALLA = /^pantalla-\d{1,2}\.png$/;
const CORRIDA = /^c-\d{1,6}$/;

/** Qué está mal en la petición, dicho para Johan: el campo que falló, no siempre el texto. */
function errorDePeticion(issues: { path: PropertyKey[]; message: string }[], cuerpo: unknown): string {
  const campo = String(issues[0]?.path[0] ?? 'texto');
  const valor = (cuerpo as Record<string, unknown> | null)?.[campo];
  if (campo === 'carrilId') return `La oficina no reconoce el carril «${String(valor).slice(0, 40)}».`;
  if (campo === 'repo') return 'El repositorio va como dueño/nombre.';
  if (campo === 'modo') return 'El pedido no dice si es algo nuevo o un ajuste.';
  return 'Escribe qué necesitas (hasta 4000 caracteres).';
}

export function registrarRutasCarriles(api: FastifyInstance, carriles: RutasCarriles) {
  api.get('/api/repos', async () => ({ repos: carriles.repos() }));

  api.get<{ Params: { id: string; archivo: string } }>('/api/corridas/:id/pantallas/:archivo', async (req, reply) => {
    const { id, archivo } = req.params;
    if (!CORRIDA.test(id) || !PANTALLA.test(archivo)) return reply.code(404).send({ error: 'No existe esa pantalla.' });
    const datos = await carriles.pantalla(id, archivo);
    if (!datos) return reply.code(404).send({ error: 'No existe esa pantalla.' });
    return reply.header('content-type', 'image/png').header('cache-control', 'private, max-age=3600').send(Buffer.from(datos));
  });

  api.post('/api/peticiones', async (req, reply) => {
    const cuerpo = esquemaPeticion.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: errorDePeticion(cuerpo.error.issues, req.body) });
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
