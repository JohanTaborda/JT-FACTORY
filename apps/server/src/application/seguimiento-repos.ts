// Caso de uso: los repositorios que sigue la fábrica. Guarda la lista (ajuste github.seguidos),
// aplica los eventos "repositorio fuera de seguimiento" y "en seguimiento", y dice si un aviso del
// webhook se procesa. La consulta a GitHub es la única que cambia la lista.
import type { EventoGithub } from '../domain/office/engine';
import { avisarNoVistos, entrarRepositorios, mismosRepositorios, retirarRepositorios } from '../domain/office/seguimiento';
import { AJUSTE_SEGUIDOS } from './consultar-metricas';
import type { DepsOficina } from './dependencias';
import { aplicarCambios, type ProcesarEventoPr } from './procesar-evento-pr';

export { AJUSTE_SEGUIDOS };
/** Los repositorios de GITHUB_REPOS que el token no ve y ya se avisaron en Actividad. */
export const AJUSTE_NO_VISTOS = 'github.no_vistos';

export function crearSeguimientoRepos(deps: DepsOficina) {
  const { almacen, reloj, alertas, nuevoId } = deps;
  const ctx = () => ({ ahora: reloj.ahora(), alertas, nuevoId });
  /** Los repositorios que se seguían; null si todavía no hay lista (antes de la primera consulta con esta regla). */
  const guardados = () => almacen.leerAjuste<string[]>(AJUSTE_SEGUIDOS);

  return {
    guardados,

    /** ¿Se procesa un aviso del webhook de este repositorio? Sin lista todavía, sí (como antes). */
    admite: (repo: string) => {
      const seguidos = guardados();
      return !seguidos || seguidos.some((r) => r.toLowerCase() === repo.toLowerCase());
    },

    /** Los que salieron en una consulta: tarjetas cerradas una por una con el motivo, PRs abiertos retirados y un solo hito. */
    retirar: (repos: string[]) => {
      if (!repos.length) return;
      const cambios = retirarRepositorios({ prs: almacen.leerPrs(), decisiones: almacen.leerDecisiones() }, repos, ctx());
      aplicarCambios(deps, cambios, {
        tipo: 'github.repositorios_fuera',
        payload: { repos, prsRetirados: (cambios.retirados ?? []).map((p) => p.url), tarjetasCerradas: cambios.decisiones.map((d) => d.id) },
      });
    },

    /** Los que entraron (o volvieron) en una consulta: un solo hito; sus PRs llegan con la consulta. */
    entrar: (repos: string[]) => {
      if (repos.length) aplicarCambios(deps, entrarRepositorios(repos, ctx()), { tipo: 'github.repositorios_en_seguimiento', payload: { repos } });
    },

    /**
     * Los de GITHUB_REPOS que el token no ve: un hito solo si la situación cambió respecto a lo ya
     * avisado (se guarda en la base, así reiniciar no lo repite). Si se arreglan, no hay hito propio.
     */
    noVistos: (repos: string[]) => {
      const avisados = almacen.leerAjuste<string[]>(AJUSTE_NO_VISTOS) ?? [];
      if (mismosRepositorios(avisados, repos)) return;
      almacen.guardar({ ajustes: { [AJUSTE_NO_VISTOS]: repos } });
      if (repos.length) aplicarCambios(deps, avisarNoVistos(repos, ctx()), { tipo: 'github.repositorios_no_vistos', payload: { repos } });
    },

    guardar: (seguidos: string[]) => almacen.guardar({ ajustes: { [AJUSTE_SEGUIDOS]: seguidos } }),
  };
}

export type SeguimientoRepos = ReturnType<typeof crearSeguimientoRepos>;

/**
 * Un aviso del webhook: si su repositorio no está en el seguimiento, no cambia nada y devuelve
 * `ignorado` con el nombre (el adaptador responde 202 y lo anota); si está, se procesa como siempre.
 */
export function crearRecibirAvisoGithub({ procesar, seguimiento }: { procesar: ProcesarEventoPr; seguimiento: Pick<SeguimientoRepos, 'admite'> }) {
  return (evento: EventoGithub): { ignorado?: string } => {
    const repo = evento.tipo === 'pr' ? evento.pr.repo : evento.repo;
    if (!seguimiento.admite(repo)) return { ignorado: repo };
    procesar(evento);
    return {};
  };
}
