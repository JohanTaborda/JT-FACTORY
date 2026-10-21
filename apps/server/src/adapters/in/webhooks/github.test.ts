import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import type { EventoGithub } from '../../../domain/office/engine';
import { eventoDesdeWebhook, firmaValida, registrarWebhookGithub } from './github';

const SECRETO = 'secreto-de-prueba';
const firmar = (cuerpo: string, secreto = SECRETO) => 'sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex');

const prPayload = (cambios: Record<string, unknown> = {}) => ({
  action: 'opened',
  repository: { full_name: 'johan/prueba' },
  pull_request: {
    number: 7, title: 'Agregar botón de exportar', html_url: 'https://github.com/johan/prueba/pull/7',
    head: { ref: 'feature/exportar', sha: 'aaa111' }, draft: false, state: 'open', merged: false,
    created_at: '2026-10-20T14:00:00Z', merged_at: null, closed_at: null, ...cambios,
  },
});

describe('firma del webhook de GitHub', () => {
  it('acepta solo la firma HMAC-SHA256 del cuerpo exacto con el secreto', () => {
    const cuerpo = Buffer.from('{"a":1}');
    expect(firmaValida(SECRETO, cuerpo, firmar('{"a":1}'))).toBe(true);
    expect(firmaValida(SECRETO, cuerpo, firmar('{"a":2}'))).toBe(false);
    expect(firmaValida(SECRETO, cuerpo, firmar('{"a":1}', 'otro'))).toBe(false);
    expect(firmaValida(SECRETO, cuerpo, undefined)).toBe(false);
    expect(firmaValida(SECRETO, cuerpo, 'sha1=abc')).toBe(false);
    expect(firmaValida(SECRETO, cuerpo, 'sha256=corta')).toBe(false);
    expect(firmaValida('', cuerpo, firmar('{"a":1}', ''))).toBe(false);
  });
});

describe('traducción de los avisos de GitHub', () => {
  it('pull_request abierto → evento de PR con fechas de Bogotá y sin dato de CI', () => {
    expect(eventoDesdeWebhook('pull_request', prPayload())).toEqual({
      tipo: 'pr',
      pr: {
        repo: 'johan/prueba', numero: 7, titulo: 'Agregar botón de exportar', url: 'https://github.com/johan/prueba/pull/7',
        rama: 'feature/exportar', sha: 'aaa111', borrador: false, estado: 'abierto', abierto: '2026-10-20T09:00',
      },
    });
  });

  it('pull_request cerrado: fusionado o cerrado sin fusionar', () => {
    const fusionado = eventoDesdeWebhook('pull_request', prPayload({ state: 'closed', merged: true, merged_at: '2026-10-20T15:30:00Z', closed_at: '2026-10-20T15:30:00Z' }));
    expect(fusionado).toMatchObject({ tipo: 'pr', pr: { estado: 'fusionado', fusionado: '2026-10-20T10:30' } });
    const cerrado = eventoDesdeWebhook('pull_request', prPayload({ state: 'closed', closed_at: '2026-10-20T15:30:00Z' }));
    expect(cerrado).toMatchObject({ tipo: 'pr', pr: { estado: 'cerrado', cerrado: '2026-10-20T10:30' } });
  });

  it('workflow_run → evento de CI del commit', () => {
    const run = (status: string, conclusion: string | null) => ({ repository: { full_name: 'johan/prueba' }, workflow_run: { head_sha: 'aaa111', status, conclusion } });
    expect(eventoDesdeWebhook('workflow_run', run('in_progress', null))).toEqual({ tipo: 'ci', repo: 'johan/prueba', sha: 'aaa111', ci: 'pendiente' });
    expect(eventoDesdeWebhook('workflow_run', run('completed', 'success'))).toMatchObject({ ci: 'verde' });
    expect(eventoDesdeWebhook('workflow_run', run('completed', 'failure'))).toMatchObject({ ci: 'rojo' });
  });

  it('ignora otros avisos', () => {
    expect(eventoDesdeWebhook('push', { ref: 'refs/heads/main' })).toBeNull();
    expect(eventoDesdeWebhook('pull_request', { action: 'opened' })).toBeNull();
  });
});

describe('POST /api/webhooks/github', () => {
  const montar = (secreto = SECRETO) => {
    const recibidos: EventoGithub[] = [];
    const app = Fastify();
    registrarWebhookGithub(app, { secreto, procesar: (e) => { recibidos.push(e); } });
    return { app, recibidos };
  };
  const enviar = (app: ReturnType<typeof Fastify>, evento: string, cuerpo: string, firma?: string) =>
    app.inject({
      method: 'POST', url: '/api/webhooks/github', payload: cuerpo,
      headers: { 'content-type': 'application/json', 'x-github-event': evento, ...(firma ? { 'x-hub-signature-256': firma } : {}) },
    });

  it('con firma válida entrega el evento al caso de uso', async () => {
    const { app, recibidos } = montar();
    const cuerpo = JSON.stringify(prPayload());
    const r = await enviar(app, 'pull_request', cuerpo, firmar(cuerpo));
    expect(r.statusCode).toBe(200);
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0]).toMatchObject({ tipo: 'pr', pr: { numero: 7 } });
  });

  it('rechaza firma ausente o inválida con 401, sin procesar nada', async () => {
    const { app, recibidos } = montar();
    const cuerpo = JSON.stringify(prPayload());
    expect((await enviar(app, 'pull_request', cuerpo)).statusCode).toBe(401);
    expect((await enviar(app, 'pull_request', cuerpo, firmar(cuerpo + ' '))).statusCode).toBe(401);
    // Firmado con el cuerpo original y enviado con espacios: la firma es sobre los bytes exactos.
    expect((await enviar(app, 'pull_request', JSON.stringify(prPayload(), null, 2), firmar(cuerpo))).statusCode).toBe(401);
    expect(recibidos).toEqual([]);
  });

  it('sin GITHUB_WEBHOOK_SECRET el webhook está desactivado (503)', async () => {
    const { app, recibidos } = montar('');
    const cuerpo = JSON.stringify(prPayload());
    expect((await enviar(app, 'pull_request', cuerpo, firmar(cuerpo, ''))).statusCode).toBe(503);
    expect(recibidos).toEqual([]);
  });

  it('responde al ping y acepta sin procesar los avisos que no usa', async () => {
    const { app, recibidos } = montar();
    const ping = JSON.stringify({ zen: 'Keep it logically awesome.' });
    expect((await enviar(app, 'ping', ping, firmar(ping))).statusCode).toBe(200);
    const push = JSON.stringify({ ref: 'refs/heads/main' });
    expect((await enviar(app, 'push', push, firmar(push))).statusCode).toBe(202);
    expect(recibidos).toEqual([]);
  });
});
