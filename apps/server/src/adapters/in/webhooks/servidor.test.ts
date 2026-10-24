import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import type { EventoGithub } from '../../../domain/office/engine';
import { crearServidorWebhooks } from './servidor';

const SECRETO = 'secreto-de-prueba';
const firmar = (cuerpo: string) => 'sha256=' + createHmac('sha256', SECRETO).update(cuerpo).digest('hex');
const pr = (titulo = 'Agregar botón de exportar') => JSON.stringify({
  action: 'opened',
  repository: { full_name: 'johan/prueba' },
  pull_request: {
    number: 7, title: titulo, html_url: 'https://github.com/johan/prueba/pull/7',
    head: { ref: 'feature/exportar', sha: 'aaa111' }, draft: false, state: 'open', merged: false,
    created_at: '2026-10-20T14:00:00Z', merged_at: null, closed_at: null,
  },
});

interface Montado { app: ReturnType<typeof crearServidorWebhooks>; recibidos: EventoGithub[]; registro: string[] }
let abierto: Montado | null = null;
afterEach(async () => { await abierto?.app.close(); abierto = null; });

function montar(): Montado {
  const recibidos: EventoGithub[] = [];
  const registro: string[] = [];
  const app = crearServidorWebhooks({
    secretoGithub: SECRETO,
    procesarEventoGithub: (e) => { recibidos.push(e); },
    log: { write: (linea: string) => { registro.push(linea); } },
  });
  return (abierto = { app, recibidos, registro });
}

const enviar = (s: Montado, url: string, cuerpo: string, firma?: string) =>
  s.app.inject({
    method: 'POST', url, payload: cuerpo,
    headers: { 'content-type': 'application/json', 'x-github-event': 'pull_request', ...(firma ? { 'x-hub-signature-256': firma } : {}) },
  });

describe('puerto de webhooks (lo único que publica Tailscale Funnel)', () => {
  it('POST /webhooks/github con firma válida entrega el evento; sin firma o con firma inválida, 401', async () => {
    const s = montar();
    const cuerpo = pr();
    expect((await enviar(s, '/webhooks/github', cuerpo, firmar(cuerpo))).statusCode).toBe(200);
    expect(s.recibidos).toHaveLength(1);
    expect((await enviar(s, '/webhooks/github', cuerpo)).statusCode).toBe(401);
    expect((await enviar(s, '/webhooks/github', cuerpo, firmar(cuerpo + ' '))).statusCode).toBe(401);
    expect(s.recibidos).toHaveLength(1);
  });

  it('la oficina, el inicio de sesión, la API, el WebSocket y /salud no existen en este puerto', async () => {
    const s = montar();
    const cuerpo = pr();
    const rutas: [string, string][] = [
      ['GET', '/'], ['GET', '/index.html'], ['GET', '/salud'], ['GET', '/login'], ['POST', '/login'],
      ['POST', '/api/login'], ['GET', '/api/estado'], ['GET', '/api/salud'], ['GET', '/api/ws'], ['GET', '/ws'],
      ['POST', '/api/webhooks/github'], ['GET', '/webhooks/github'], ['GET', '/webhooks/'],
      // Sentry se conecta en la fase 13: hasta entonces su ruta tampoco existe.
      ['POST', '/webhooks/sentry'],
    ];
    for (const [method, url] of rutas) {
      const r = await s.app.inject({ method: method as 'GET', url, payload: method === 'POST' ? cuerpo : undefined, headers: { 'x-hub-signature-256': firmar(cuerpo) } });
      expect(r.statusCode, `${method} ${url}`).toBe(404);
      expect(r.json()).toEqual({ error: 'No existe.' });
    }
    expect(s.recibidos).toEqual([]);
  });

  it('acepta avisos de hasta 5 MB (GitHub manda PRs grandes) y rechaza los más grandes', async () => {
    const s = montar();
    const grande = pr('x'.repeat(2 * 1024 * 1024));
    expect((await enviar(s, '/webhooks/github', grande, firmar(grande))).statusCode).toBe(200);
    const demasiado = pr('x'.repeat(5 * 1024 * 1024 + 10));
    expect((await enviar(s, '/webhooks/github', demasiado, firmar(demasiado))).statusCode).toBe(413);
  });

  it('el registro nunca guarda el cuerpo ni los encabezados de la firma', async () => {
    const s = montar();
    const cuerpo = pr('TITULO-PRIVADO');
    const firma = firmar(cuerpo);
    await enviar(s, '/webhooks/github', cuerpo, firma);
    await enviar(s, '/webhooks/github', cuerpo, firmar('otro'));
    const registro = s.registro.join('\n');
    expect(registro).toContain('/webhooks/github');
    expect(registro).not.toContain('TITULO-PRIVADO');
    expect(registro).not.toContain(firma.slice(7));
    expect(registro).not.toContain(firmar('otro').slice(7));
    expect(registro.toLowerCase()).not.toContain('x-hub-signature');
  });
});
