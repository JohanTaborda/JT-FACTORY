// Adaptador de entrada HTTP: Fastify con el inicio de sesión, la API (incluido el chat con IA), el
// WebSocket y el webhook de GitHub. Todas las rutas exigen la sesión, salvo el login y el webhook (que exige su firma).
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyRequest } from 'fastify';
import { esquemaLogin, esquemaResolverDecision, type Decision, type FotoServidor } from '@jt/shared';
import type { EventoGithub } from '../../../domain/office/engine';
import type { ResultadoSesion } from '../../../application/iniciar-sesion';
import type { ResultadoDecision } from '../../../application/despachar-decision';
import type { TiempoRealWs } from '../../out/ws/tiempo-real';
import { registrarWebhookGithub } from '../webhooks/github';
import { registrarRutasIA, type RutasIA } from './ia';

export const COOKIE = 'jt_sesion';
const DURACION_MS = 7 * 24 * 3_600_000;

/** Rutas que no piden sesión: el login y el webhook, que se valida con su firma. */
export const RUTAS_PUBLICAS = new Set(['POST /api/login', 'POST /api/webhooks/github']);

export interface DepsServidor {
  consultas: { foto: () => FotoServidor; metricas: () => unknown; historial: () => { decisiones: Decision[] } };
  despacharDecision: (id: string, opcionId: string) => ResultadoDecision;
  iniciarSesion: (contrasena: string) => ResultadoSesion;
  procesarEventoGithub: (evento: EventoGithub) => void;
  secretoSesion: string;
  secretoWebhook: string;
  /** En producción la cookie solo viaja por HTTPS. */
  produccion: boolean;
  tiempoReal: TiempoRealWs;
  /** Chat, opinión y juntas con IA (fase 9). */
  ia?: RutasIA;
  ahoraMs?: () => number;
  log?: boolean;
}

export function crearServidor(deps: DepsServidor) {
  const ahoraMs = deps.ahoraMs ?? Date.now;
  const app = Fastify({ logger: deps.log ? { level: 'info' } : false, bodyLimit: 1_048_576 });
  const rutas: { metodo: string; url: string }[] = [];
  app.addHook('onRoute', (r) => {
    for (const m of [r.method].flat()) rutas.push({ metodo: m, url: r.url });
  });

  app.register(cookie, { secret: deps.secretoSesion });
  app.register(websocket);

  /** La sesión es la fecha de vencimiento firmada con SESSION_SECRET. */
  const sesionValida = (req: FastifyRequest) => {
    const valor = req.cookies[COOKIE];
    if (!valor) return false;
    const firmada = req.unsignCookie(valor);
    const vence = Number(firmada.value);
    return firmada.valid && Number.isFinite(vence) && vence > ahoraMs();
  };

  app.addHook('onRequest', async (req, reply) => {
    const ruta = `${req.method} ${req.routeOptions.url ?? req.url}`;
    if (RUTAS_PUBLICAS.has(ruta)) return;
    if (!sesionValida(req)) return reply.code(401).send({ error: 'Inicia sesión.' });
  });

  app.register(async (api) => {
    api.post('/api/login', async (req, reply) => {
      const cuerpo = esquemaLogin.safeParse(req.body);
      if (!cuerpo.success) return reply.code(400).send({ error: 'Falta la contraseña.' });
      const r = deps.iniciarSesion(cuerpo.data.contrasena);
      if (!r.ok) {
        return r.motivo === 'espera'
          ? reply.code(429).header('retry-after', String(r.esperaSegundos)).send({ error: `Demasiados intentos. Espera ${r.esperaSegundos} s.`, esperaSegundos: r.esperaSegundos })
          : reply.code(401).send({ error: 'Contraseña incorrecta.' });
      }
      reply.setCookie(COOKIE, String(ahoraMs() + DURACION_MS), {
        signed: true, httpOnly: true, sameSite: 'strict', secure: deps.produccion, path: '/', maxAge: DURACION_MS / 1000,
      });
      return { ok: true };
    });

    api.post('/api/logout', async (_req, reply) => {
      reply.clearCookie(COOKIE, { path: '/' });
      return { ok: true };
    });

    api.get('/api/sesion', async () => ({ ok: true }));
    api.get('/api/estado', async () => deps.consultas.foto());
    api.get('/api/metricas', async () => deps.consultas.metricas());
    api.get('/api/historial', async () => deps.consultas.historial());

    api.post<{ Params: { id: string } }>('/api/decisiones/:id', async (req, reply) => {
      const cuerpo = esquemaResolverDecision.safeParse(req.body);
      if (!cuerpo.success) return reply.code(400).send({ error: 'Falta la opción elegida.' });
      const r = deps.despacharDecision(req.params.id, cuerpo.data.opcionId);
      if (r.ok) return r;
      return reply.code(r.codigo === 'no_existe' ? 404 : r.codigo === 'opcion_invalida' ? 400 : 409).send(r);
    });

    if (deps.ia) registrarRutasIA(api, deps.ia, (m) => app.log.warn(m));

    api.get('/api/ws', { websocket: true }, (socket) => deps.tiempoReal.conectar(socket));
  });

  registrarWebhookGithub(app, { secreto: deps.secretoWebhook, procesar: deps.procesarEventoGithub });

  return { app, rutas };
}
