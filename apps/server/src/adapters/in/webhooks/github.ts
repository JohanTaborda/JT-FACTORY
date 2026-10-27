// Adaptador de entrada: el webhook de GitHub. Verifica la firma X-Hub-Signature-256 sobre los
// bytes exactos del cuerpo y entrega el mismo evento que la consulta cada 5 minutos al mismo caso
// de uso. En el servidor llega por Tailscale Funnel a POST /webhooks/github, en el puerto de
// webhooks; el puerto principal conserva POST /api/webhooks/github.
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { fechaBogota, type EstadoCi } from '@jt/shared';
import type { EventoGithub } from '../../../domain/office/engine';

/** ¿La firma `sha256=<hex>` corresponde al cuerpo con este secreto? Sin secreto, nunca. */
export function firmaValida(secreto: string, cuerpo: Buffer, firma: string | undefined): boolean {
  if (!secreto || !firma?.startsWith('sha256=')) return false;
  const esperada = Buffer.from('sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex'));
  const recibida = Buffer.from(firma);
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

const bogota = (iso?: string | null) => (iso ? fechaBogota(Date.parse(iso)) : undefined);

/** Estado de una ejecución de GitHub Actions. */
export function ciDeEjecucion(status: string, conclusion: string | null): EstadoCi {
  if (status !== 'completed') return 'pendiente';
  return conclusion === 'success' || conclusion === 'neutral' || conclusion === 'skipped' ? 'verde' : 'rojo';
}

interface PayloadPr {
  repository?: { full_name?: string };
  pull_request?: {
    number: number; title: string; html_url: string; head: { ref: string; sha: string }; draft?: boolean;
    state: 'open' | 'closed'; merged?: boolean; created_at: string; merged_at?: string | null; closed_at?: string | null;
  };
  workflow_run?: { head_sha: string; status: string; conclusion: string | null };
}

/**
 * Traduce un aviso de GitHub al evento del motor. Un workflow_run trae una sola ejecución: si el
 * commit tiene varias, la consulta cada 5 minutos corrige el resultado combinado.
 */
export function eventoDesdeWebhook(nombre: string, payload: unknown): EventoGithub | null {
  const p = payload as PayloadPr;
  const repo = p.repository?.full_name;
  if (!repo) return null;
  if (nombre === 'pull_request' && p.pull_request) {
    const pr = p.pull_request;
    const estado = pr.state === 'open' ? 'abierto' : pr.merged ? 'fusionado' : 'cerrado';
    return {
      tipo: 'pr',
      pr: {
        repo, numero: pr.number, titulo: pr.title, url: pr.html_url, rama: pr.head.ref, sha: pr.head.sha,
        borrador: !!pr.draft, estado, abierto: bogota(pr.created_at)!,
        ...(estado === 'fusionado' ? { fusionado: bogota(pr.merged_at) } : {}),
        ...(estado === 'cerrado' ? { cerrado: bogota(pr.closed_at) } : {}),
      },
    };
  }
  if (nombre === 'workflow_run' && p.workflow_run) {
    return { tipo: 'ci', repo, sha: p.workflow_run.head_sha, ci: ciDeEjecucion(p.workflow_run.status, p.workflow_run.conclusion) };
  }
  return null;
}

/** Lo que contesta el caso de uso: `ignorado` con el repositorio si la fábrica no lo sigue. */
export type ResultadoAviso = { ignorado?: string } | void;

export function registrarWebhookGithub(app: FastifyInstance, { ruta = '/api/webhooks/github', secreto, procesar }: {
  ruta?: string;
  secreto: string;
  procesar: (evento: EventoGithub) => ResultadoAviso;
}) {
  // Plugin encapsulado: solo esta ruta recibe el cuerpo crudo, que es lo que firma GitHub.
  app.register(async (sub) => {
    sub.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, cuerpo, listo) => listo(null, cuerpo));
    sub.post(ruta, async (req, reply) => {
      if (!secreto) return reply.code(503).send({ error: 'El webhook está desactivado: falta GITHUB_WEBHOOK_SECRET.' });
      const cuerpo = req.body as Buffer;
      if (!Buffer.isBuffer(cuerpo) || !firmaValida(secreto, cuerpo, req.headers['x-hub-signature-256'] as string | undefined)) {
        return reply.code(401).send({ error: 'Firma inválida.' });
      }
      const nombre = String(req.headers['x-github-event'] ?? '');
      if (nombre === 'ping') return { ok: true };
      let payload: unknown;
      try { payload = JSON.parse(cuerpo.toString('utf8')); } catch { return reply.code(400).send({ error: 'JSON inválido.' }); }
      const evento = eventoDesdeWebhook(nombre, payload);
      if (!evento) return reply.code(202).send({ ok: true, ignorado: nombre });
      const resultado = procesar(evento);
      if (resultado?.ignorado) {
        // Solo el nombre del repositorio: nunca el contenido del aviso.
        req.log.info(`Webhook de GitHub ignorado: ${resultado.ignorado} no está en seguimiento.`);
        return reply.code(202).send({ ok: true, ignorado: 'repositorio' });
      }
      return { ok: true };
    });
  });
}
