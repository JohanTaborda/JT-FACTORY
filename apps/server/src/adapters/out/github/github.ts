// Adaptador de salida: GitHub con Octokit. Lee los repositorios que ve el token, sus PRs y el
// resultado de GitHub Actions de cada PR abierto. Solo lectura en la fase 7.
import { Octokit } from '@octokit/rest';
import { fechaBogota, type EstadoCi } from '@jt/shared';
import type { PrRemoto } from '../../../domain/office/engine';
import type { PuertoGit } from '../../../ports/git';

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

export function crearGitGithub(token: string): PuertoGit {
  const octokit = new Octokit({ auth: token, userAgent: 'jt-factory' });
  const partes = (repo: string) => {
    const [owner, name] = repo.split('/');
    return { owner, repo: name };
  };

  return {
    async listarRepos() {
      const repos = await octokit.paginate(octokit.rest.repos.listForAuthenticatedUser, { per_page: 100 });
      return repos.map((r) => r.full_name);
    },

    async listarPrs(repo, desde) {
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
    },
  };
}
