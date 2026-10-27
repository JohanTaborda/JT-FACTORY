// Adaptador de entrada: el segundo puerto local (127.0.0.1:PUERTO_WEBHOOKS), el único al que llega
// Tailscale Funnel desde internet. Solo atiende POST /webhooks/github, validado con su firma: la
// oficina, el inicio de sesión, la API y el WebSocket no existen aquí (cualquier otra ruta es 404).
// El webhook de Sentry (/webhooks/sentry) se conecta en la fase 13.
import Fastify, { type FastifyRequest } from 'fastify';
import type { EventoGithub } from '../../../domain/office/engine';
import { registrarWebhookGithub, type ResultadoAviso } from './github';

/** GitHub manda avisos grandes (un PR con descripción larga); el puerto principal admite 1 MB. */
const LIMITE_CUERPO = 5 * 1024 * 1024;

export function crearServidorWebhooks({ secretoGithub, procesarEventoGithub, log = false }: {
  secretoGithub: string;
  procesarEventoGithub: (evento: EventoGithub) => ResultadoAviso;
  /** true: registro en la salida estándar; un destino propio en las pruebas. */
  log?: boolean | { write: (linea: string) => void };
}) {
  const app = Fastify({
    bodyLimit: LIMITE_CUERPO,
    trustProxy: '127.0.0.1',
    logger: log && {
      level: 'info',
      ...(log === true ? {} : { stream: log }),
      // Del pedido solo se anota el método y la ruta: nunca el cuerpo ni los encabezados (la firma).
      serializers: {
        req: (req: FastifyRequest) => ({ method: req.method, url: req.url.split('?')[0] }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
    },
  });
  registrarWebhookGithub(app, { ruta: '/webhooks/github', secreto: secretoGithub, procesar: procesarEventoGithub });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'No existe.' }));
  return app;
}

/**
 * Abre el puerto de webhooks. Si otro programa lo ocupa: en desarrollo avisa y el servidor sigue
 * sin ese puerto (true si escucha); en producción lanza un error claro, para que la fábrica se
 * detenga y systemd y el aviso de caída lo noten.
 */
export async function escucharWebhooks(app: ReturnType<typeof crearServidorWebhooks>, { puerto, host, produccion, avisar }: {
  puerto: number;
  host: string;
  produccion: boolean;
  avisar: (mensaje: string) => void;
}): Promise<boolean> {
  try {
    await app.listen({ port: puerto, host });
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
    if (produccion) {
      throw new Error(`Puerto de webhooks ${puerto} ocupado: en producción la fábrica no arranca sin él. Libera el puerto o cambia PUERTO_WEBHOOKS.`);
    }
    avisar(`Puerto de webhooks ${puerto} ocupado; el servidor sigue sin ese puerto.`);
    return false;
  }
}
