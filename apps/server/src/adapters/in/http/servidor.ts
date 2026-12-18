// Adaptador de entrada HTTP: Fastify con el inicio de sesión, la API (incluido el chat con IA), el
// WebSocket, el webhook de GitHub, /salud y, en producción, la web compilada en el mismo origen.
// Todas las rutas de la API exigen la sesión, salvo el login y el webhook (que exige su firma).
// Fuera de /api solo están /salud y la web, que no tienen datos.
import { sep } from 'node:path';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyRequest } from 'fastify';
import { esquemaLogin, esquemaResolverDecision, type Decision, type FotoServidor } from '@jt/shared';
import type { EventoGithub } from '../../../domain/office/engine';
import type { ResultadoSesion } from '../../../application/iniciar-sesion';
import type { ResultadoDecision } from '../../../application/despachar-decision';
import type { Salud } from '../../../application/salud';
import type { TiempoRealWs } from '../../out/ws/tiempo-real';
import { registrarWebhookGithub, type ResultadoAviso } from '../webhooks/github';
import { registrarRutasCarriles, type RutasCarriles } from './carriles';
import { registrarRutasProyectos, type RutasProyectos } from './proyectos';
import { registrarRutasAuditoria, type RutasAuditoria } from './auditoria';
import { registrarRutasAvisos, type RutasAvisos } from './avisos';
import { registrarRutasIA, type RutasIA } from './ia';

export const COOKIE = 'jt_sesion';
const DURACION_MS = 7 * 24 * 3_600_000;

/** Rutas que no piden sesión: el login y el webhook, que se valida con su firma. */
export const RUTAS_PUBLICAS = new Set(['POST /api/login', 'POST /api/webhooks/github']);

export interface DepsServidor {
  consultas: { foto: () => FotoServidor; metricas: () => unknown; historial: () => { decisiones: Decision[] } };
  despacharDecision: (id: string, opcionId: string, instruccion?: string) => ResultadoDecision | Promise<ResultadoDecision>;
  iniciarSesion: (contrasena: string) => ResultadoSesion;
  procesarEventoGithub: (evento: EventoGithub) => ResultadoAviso;
  secretoSesion: string;
  secretoWebhook: string;
  /** En producción la cookie solo viaja por HTTPS. */
  produccion: boolean;
  tiempoReal: TiempoRealWs;
  /** Versión y estado de la base, para GET /salud. */
  salud: () => Salud;
  /** La web compilada (apps/web/dist) en producción; en el PC la sirve Vite. */
  carpetaWeb?: string;
  /** Chat, opinión y juntas con IA (fase 9). */
  ia?: RutasIA;
  /** Peticiones, repositorios y brief de Juan (fase 11). */
  carriles?: RutasCarriles;
  /** La pantalla de Proyectos de Gerencia y su vista previa (fase 11, parte 4). */
  proyectos?: RutasProyectos;
  /** Avisos al celular (fase 12, parte c). */
  avisos?: RutasAvisos;
  /** Revisión de Martín y hallazgos (fase 13). */
  auditoria?: RutasAuditoria;
  ahoraMs?: () => number;
  log?: boolean;
}

export function crearServidor(deps: DepsServidor) {
  const ahoraMs = deps.ahoraMs ?? Date.now;
  // Tailscale Serve entrega las peticiones desde 127.0.0.1: solo de ahí se cree X-Forwarded-For.
  const app = Fastify({ logger: deps.log ? { level: 'info' } : false, bodyLimit: 1_048_576, trustProxy: '127.0.0.1' });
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
    // Se mira la ruta que encontró Fastify (no solo la URL, que puede venir codificada) y la URL,
    // para que una ruta de la API que no existe tampoco responda sin sesión.
    const patron = req.routeOptions.url ?? req.url;
    if (!patron.startsWith('/api/') && !req.url.startsWith('/api/')) return;
    if (RUTAS_PUBLICAS.has(`${req.method} ${patron}`)) return;
    if (!sesionValida(req)) return reply.code(401).send({ error: 'Inicia sesión.' });
  });

  app.get('/salud', async (_req, reply) => {
    const salud = deps.salud();
    return reply.code(salud.estado === 'ok' ? 200 : 503).header('cache-control', 'no-store').send(salud);
  });

  if (deps.carpetaWeb) {
    // Los archivos de assets/ llevan su huella en el nombre (Vite): se guardan un año. index.html
    // se revisa siempre, así una versión nueva llega al recargar.
    const assets = `${sep}assets${sep}`;
    app.register(fastifyStatic, {
      root: deps.carpetaWeb,
      setHeaders: (reply, ruta) => reply.header('cache-control', ruta.includes(assets) ? 'public, max-age=31536000, immutable' : 'no-cache'),
    });
    // Las rutas de la interfaz (sin extensión) reciben index.html; lo demás, 404.
    app.setNotFoundHandler((req, reply) => {
      const ruta = req.url.split('?')[0];
      if (req.method === 'GET' && !req.url.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(ruta)) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({ error: 'No existe.' });
    });
  }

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
      const r = await deps.despacharDecision(req.params.id, cuerpo.data.opcionId, cuerpo.data.instruccion);
      if (r.ok) return r;
      return reply.code(r.codigo === 'no_existe' ? 404 : r.codigo === 'opcion_invalida' ? 400 : r.codigo === 'fallo' ? 502 : 409).send(r);
    });

    if (deps.ia) registrarRutasIA(api, deps.ia, (m) => app.log.warn(m));
    if (deps.carriles) registrarRutasCarriles(api, deps.carriles);
    if (deps.proyectos) registrarRutasProyectos(api, deps.proyectos);
    if (deps.avisos) registrarRutasAvisos(api, deps.avisos);
    if (deps.auditoria) registrarRutasAuditoria(api, deps.auditoria);

    api.get('/api/ws', { websocket: true }, (socket) => deps.tiempoReal.conectar(socket));
  });

  registrarWebhookGithub(app, { secreto: deps.secretoWebhook, procesar: deps.procesarEventoGithub });

  return { app, rutas };
}
