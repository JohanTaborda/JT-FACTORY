import { describe, expect, it } from 'vitest';
import { crearPrsGithub } from './prs';

/** Un GitHub falso: responde según el método y la ruta, y guarda lo que se pidió. */
function github(respuestas: Record<string, { status: number; body: unknown }>) {
  const pedidos: { metodo: string; ruta: string; cuerpo?: unknown }[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    const ruta = new URL(url).pathname + new URL(url).search;
    const metodo = init?.method ?? 'GET';
    pedidos.push({ metodo, ruta, cuerpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = respuestas[`${metodo} ${new URL(url).pathname}`] ?? { status: 404, body: { message: 'Not Found' } };
    return new Response(r.status === 204 ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
  }) as typeof globalThis.fetch;
  return { fetch, pedidos };
}

describe('PRs de las corridas con el token de los agentes', () => {
  it('abre el PR de la rama hacia develop', async () => {
    const g = github({ 'POST /repos/JohanTaborda/tienda/pulls': { status: 201, body: { number: 8, html_url: 'https://github.com/JohanTaborda/tienda/pull/8' } } });
    const prs = crearPrsGithub('tok', { fetch: g.fetch });
    expect(await prs.crear({ repo: 'JohanTaborda/tienda', rama: 'feature/corrida-3-x', base: 'develop', titulo: 'feat: x', cuerpo: 'spec' }))
      .toEqual({ numero: 8, url: 'https://github.com/JohanTaborda/tienda/pull/8' });
    expect(g.pedidos[0]!.cuerpo).toEqual({ head: 'feature/corrida-3-x', base: 'develop', title: 'feat: x', body: 'spec' });
  });

  it('si ya había un PR abierto de la rama, usa ese', async () => {
    const g = github({
      'POST /repos/JohanTaborda/tienda/pulls': { status: 422, body: { message: 'A pull request already exists' } },
      'GET /repos/JohanTaborda/tienda/pulls': { status: 200, body: [{ number: 5, html_url: 'https://github.com/JohanTaborda/tienda/pull/5' }] },
    });
    expect(await crearPrsGithub('tok', { fetch: g.fetch }).crear({ repo: 'JohanTaborda/tienda', rama: 'feature/corrida-3-x', base: 'develop', titulo: 't', cuerpo: 'c' }))
      .toEqual({ numero: 5, url: 'https://github.com/JohanTaborda/tienda/pull/5' });
  });

  it('sin permiso explica qué darle al token', async () => {
    const g = github({ 'PUT /repos/JohanTaborda/tienda/pulls/8/merge': { status: 403, body: { message: 'Resource not accessible' } } });
    await expect(crearPrsGithub('tok', { fetch: g.fetch }).fusionar('JohanTaborda/tienda', 8, 'abc')).rejects.toThrow(/GITHUB_TOKEN_AGENTES no tiene permiso para fusionar el PR #8/);
  });

  it('si GitHub responde sin mensaje, el error dice al menos el código HTTP', async () => {
    const fetch = (async () => new Response('', { status: 502 })) as unknown as typeof globalThis.fetch;
    await expect(crearPrsGithub('tok', { fetch }).crear({ repo: 'JohanTaborda/tienda', rama: 'feature/corrida-3-x', base: 'develop', titulo: 't', cuerpo: 'c' }))
      .rejects.toThrow(/No se pudo abrir el PR \(GitHub respondió 502\): sin detalle/);
  });

  it('si no hay conexión con GitHub, el error dice la causa de la red', async () => {
    const fetch = (async () => {
      const causa = Object.assign(new AggregateError([Object.assign(new Error(''), { code: 'ETIMEDOUT' })], ''), { code: 'ETIMEDOUT' });
      throw Object.assign(new TypeError('fetch failed'), { cause: causa });
    }) as unknown as typeof globalThis.fetch;
    await expect(crearPrsGithub('tok', { fetch }).crear({ repo: 'JohanTaborda/tienda', rama: 'feature/corrida-3-x', base: 'develop', titulo: 't', cuerpo: 'c' }))
      .rejects.toThrow(/No se pudo abrir el PR \(sin conexión con GitHub\): ETIMEDOUT/);
  });

  it('fusiona con merge commit y nunca borra main ni develop', async () => {
    const g = github({ 'PUT /repos/JohanTaborda/tienda/pulls/8/merge': { status: 200, body: { merged: true } } });
    const prs = crearPrsGithub('tok', { fetch: g.fetch });
    await prs.fusionar('JohanTaborda/tienda', 8, 'abc');
    expect(g.pedidos[0]!.cuerpo).toEqual({ merge_method: 'merge', sha: 'abc' });
    await expect(prs.borrarRama('JohanTaborda/tienda', 'develop')).rejects.toThrow(/nunca borran develop/);
  });
});
