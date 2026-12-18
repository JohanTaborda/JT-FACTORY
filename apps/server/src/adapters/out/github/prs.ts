// Adaptador de salida: los PRs de las corridas con Octokit y el token de escritura de los agentes.
// Abre el PR de la rama de la corrida hacia develop, lo fusiona cuando Johan lo pide desde la
// bandeja y borra la rama cuando el PR se cierra sin fusionar.
import { Octokit } from '@octokit/rest';
import type { PuertoPrs } from '../../../ports/git';

interface ErrorHttp { status?: number; message?: string; response?: unknown; cause?: unknown }

/**
 * La causa de un fallo de red (fetch failed): el código del sistema (ETIMEDOUT, ECONNRESET…), que
 * puede venir en la causa o, con IPv4 e IPv6, dentro de un AggregateError sin mensaje.
 */
function causaDeRed(e: ErrorHttp): string | null {
  let c = e.cause as { code?: string; message?: string; cause?: unknown; errors?: { code?: string }[] } | undefined;
  for (let i = 0; c && i < 4; i++) {
    const codigos = [c.code, ...(c.errors ?? []).map((x) => x.code)].filter(Boolean);
    if (codigos.length) return [...new Set(codigos)].join(', ');
    if (c.message?.trim() && c.message !== 'fetch failed') return c.message.trim();
    c = c.cause as typeof c;
  }
  return null;
}

/** Un error de GitHub dicho para Johan (sin el token: Octokit no lo pone en el mensaje). */
function explicar(e: unknown, que: string): Error {
  const { status, message } = (e ?? {}) as ErrorHttp;
  // Sin respuesta de GitHub (Octokit lo marca 500 sin response): es la red, no GitHub.
  const red = !(e as ErrorHttp)?.response ? causaDeRed((e ?? {}) as ErrorHttp) : null;
  if (red) return new Error(`No se pudo ${que} (sin conexión con GitHub): ${red}. Revisa la conexión a internet y usa Reintentar.`);
  if (status === 401) return new Error(`GitHub rechazó GITHUB_TOKEN_AGENTES al ${que}: revisa que no haya vencido.`);
  if (status === 403 || status === 404) return new Error(`GITHUB_TOKEN_AGENTES no tiene permiso para ${que}: dale acceso a ese repositorio con Contents y Pull requests en lectura y escritura.`);
  if (status === 405 || status === 409) return new Error(`GitHub no dejó ${que}: ${message ?? 'el PR no se puede fusionar así'}.`);
  return new Error(`No se pudo ${que} (GitHub respondió ${status ?? 'sin código'}): ${message?.trim() || 'sin detalle'}`);
}

export function crearPrsGithub(token: string, { fetch }: { fetch?: typeof globalThis.fetch } = {}): PuertoPrs {
  const octokit = new Octokit({ auth: token, userAgent: 'jt-factory', ...(fetch ? { request: { fetch } } : {}) });
  const partes = (repo: string) => { const [owner, nombre] = repo.split('/'); return { owner: owner!, repo: nombre! }; };

  return {
    async crear({ repo, rama, base, titulo, cuerpo }) {
      const r = partes(repo);
      try {
        const { data } = await octokit.pulls.create({ ...r, head: rama, base, title: titulo, body: cuerpo });
        return { numero: data.number, url: data.html_url };
      } catch (e) {
        // Ya había un PR abierto de esa rama (la corrida se retomó tras abrirlo): se usa ese.
        if ((e as ErrorHttp).status === 422) {
          const { data } = await octokit.pulls.list({ ...r, head: `${r.owner}:${rama}`, state: 'open' }).catch(() => ({ data: [] }));
          if (data[0]) return { numero: data[0].number, url: data[0].html_url };
        }
        throw explicar(e, 'abrir el PR');
      }
    },

    async fusionar(repo, numero, sha) {
      try {
        await octokit.pulls.merge({ ...partes(repo), pull_number: numero, merge_method: 'merge', ...(sha ? { sha } : {}) });
      } catch (e) {
        throw explicar(e, `fusionar el PR #${numero}`);
      }
    },

    async borrarRama(repo, rama) {
      if (rama === 'main' || rama === 'develop') throw new Error(`Los agentes nunca borran ${rama}.`);
      try {
        await octokit.git.deleteRef({ ...partes(repo), ref: `heads/${rama}` });
      } catch (e) {
        if ((e as ErrorHttp).status === 422 || (e as ErrorHttp).status === 404) return; // ya no existía
        throw explicar(e, `borrar la rama ${rama}`);
      }
    },
  };
}
