// Adaptador de salida: GitHub con Octokit. Lee los repositorios que ve el token, sus PRs y el
// resultado de GitHub Actions de cada PR abierto. Solo lectura hasta la fase 11. También lee de
// cada respuesta el vencimiento del token y convierte los 401 y 403 en ErrorAccesoGit.
import { createHmac } from 'node:crypto';
import { Octokit } from '@octokit/rest';
import { fechaBogota, type EstadoCi } from '@jt/shared';
import type { PrRemoto } from '../../../domain/office/engine';
import { ErrorAccesoGit, type PuertoGit } from '../../../ports/git';

const ENCABEZADO_VENCE = 'github-authentication-token-expiration';

/**
 * Vencimiento del token en hora de Bogotá, a partir del encabezado que GitHub envía con los tokens
 * que vencen ("2026-11-21 10:03:24 -0500" o "… UTC"). Sin encabezado, el token no vence.
 */
export function venceDeEncabezado(valor: string | undefined): string | undefined {
  const m = valor?.trim().match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) (UTC|[+-]\d{4})$/);
  if (!m) return undefined;
  const zona = m[3] === 'UTC' ? 'Z' : `${m[3].slice(0, 3)}:${m[3].slice(3)}`;
  const ms = Date.parse(`${m[1]}T${m[2]}${zona}`);
  return Number.isNaN(ms) ? undefined : fechaBogota(ms);
}

/** Huella del token: identifica si cambió sin guardarlo ni mostrarlo. */
export const huellaToken = (token: string, secreto: string) => createHmac('sha256', secreto).update(token).digest('hex').slice(0, 12);

interface ErrorHttp { status?: number; message?: string; response?: { headers?: Record<string, string | number | undefined> } }

/** 401: GitHub rechaza el token. 403: le falta acceso, salvo que sea el límite de consultas. */
export function errorDeAcceso(e: unknown): ErrorAccesoGit | null {
  const { status, message = '', response } = (e ?? {}) as ErrorHttp;
  if (status === 401) return new ErrorAccesoGit('invalido', 401, 'GitHub rechaza el token (401).');
  if (status !== 403) return null;
  const limite = String(response?.headers?.['x-ratelimit-remaining'] ?? '') === '0' || /rate limit/i.test(message);
  return limite ? null : new ErrorAccesoGit('sin_acceso', 403, 'El token no tiene acceso (403).');
}

/** Ejecuta una llamada y convierte los errores del token en ErrorAccesoGit. */
async function conAcceso<T>(llamada: () => Promise<T>): Promise<T> {
  try {
    return await llamada();
  } catch (e) {
    throw errorDeAcceso(e) ?? e;
  }
}

interface Ejecucion { workflow_id: number; run_number: number; status: string | null; conclusion: string | null }

const VERDE = new Set(['success', 'neutral', 'skipped']);

/**
 * CI del commit a partir de sus ejecuciones de Actions. De cada workflow cuenta la más reciente.
 * Sin ejecuciones, el PR no tiene CI ("sin CI"), que no es lo mismo que "en curso".
 */
export function ciDeEjecuciones(ejecuciones: Ejecucion[]): EstadoCi {
  if (!ejecuciones.length) return 'sin_ci';
  const ultima = new Map<number, Ejecucion>();
  for (const e of ejecuciones) {
    const previa = ultima.get(e.workflow_id);
    if (!previa || e.run_number > previa.run_number) ultima.set(e.workflow_id, e);
  }
  const vigentes = [...ultima.values()];
  if (vigentes.some((e) => e.status !== 'completed')) return 'pendiente';
  return vigentes.every((e) => VERDE.has(e.conclusion ?? '')) ? 'verde' : 'rojo';
}

interface PrApi {
  number: number; title: string; html_url: string; head: { ref: string; sha: string }; draft?: boolean;
  state: string; created_at: string; merged_at: string | null; closed_at: string | null;
}

const bogota = (iso: string) => fechaBogota(Date.parse(iso));

export function aPrRemoto(repo: string, pr: PrApi, ci?: EstadoCi): PrRemoto {
  const estado = pr.state === 'open' ? 'abierto' : pr.merged_at ? 'fusionado' : 'cerrado';
  const remoto: PrRemoto = {
    repo, numero: pr.number, titulo: pr.title, url: pr.html_url, rama: pr.head.ref, sha: pr.head.sha,
    borrador: !!pr.draft, estado, abierto: bogota(pr.created_at),
  };
  if (ci) remoto.ci = ci;
  if (estado === 'fusionado') remoto.fusionado = bogota(pr.merged_at!);
  if (estado === 'cerrado' && pr.closed_at) remoto.cerrado = bogota(pr.closed_at);
  return remoto;
}

/** `secreto` firma la huella del token (SESSION_SECRET): así la huella no sirve fuera del servidor. */
export function crearGitGithub(token: string, secreto: string, { fetch }: { fetch?: typeof globalThis.fetch } = {}): PuertoGit {
  // `fetch` solo lo cambian las pruebas, para simular GitHub sin red.
  const octokit = new Octokit({ auth: token, userAgent: 'jt-factory', ...(fetch ? { request: { fetch } } : {}) });
  const huella = huellaToken(token, secreto);
  let vence: string | undefined;
  // Cada respuesta (también las de error) trae el vencimiento del token si lo tiene.
  const leerVence = (headers?: Record<string, string | number | undefined>) => {
    const valor = headers?.[ENCABEZADO_VENCE];
    if (valor !== undefined) vence = venceDeEncabezado(String(valor));
  };
  octokit.hook.after('request', (respuesta) => leerVence(respuesta.headers));
  octokit.hook.error('request', (error) => {
    leerVence((error as ErrorHttp).response?.headers);
    throw error;
  });
  const partes = (repo: string) => {
    const [owner, name] = repo.split('/');
    return { owner, repo: name };
  };

  return {
    token: () => (vence ? { huella, vence } : { huella }),

    listarRepos: () => conAcceso(async () => {
      const repos = await octokit.paginate(octokit.rest.repos.listForAuthenticatedUser, { per_page: 100 });
      return repos.map((r) => r.full_name);
    }),

    listarPrs: (repo, desde) => conAcceso(async () => {
      const p = partes(repo);
      const abiertos = await octokit.paginate(octokit.rest.pulls.list, { ...p, state: 'open', per_page: 100 });
      // Cerrados del más reciente al más viejo, hasta el primero que se tocó antes de `desde`.
      const cerrados = await octokit.paginate(
        octokit.rest.pulls.list,
        { ...p, state: 'closed', sort: 'updated', direction: 'desc', per_page: 100 },
        (r, listo) => {
          const recientes = r.data.filter((pr) => bogota(pr.updated_at) >= desde);
          if (recientes.length < r.data.length) listo();
          return recientes;
        },
      );
      const conCi = await Promise.all(abiertos.map(async (pr) => {
        const { data } = await octokit.rest.actions.listWorkflowRunsForRepo({ ...p, head_sha: pr.head.sha, per_page: 100 });
        return aPrRemoto(repo, pr, ciDeEjecuciones(data.workflow_runs));
      }));
      return [...conCi, ...cerrados.map((pr) => aPrRemoto(repo, pr))];
    }),
  };
}
