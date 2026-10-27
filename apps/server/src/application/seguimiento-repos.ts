// Caso de uso: los repositorios que sigue la fábrica. Guarda la lista (ajuste github.seguidos),
// aplica los eventos "repositorio fuera de seguimiento" y "en seguimiento", y dice si un aviso del
// webhook se procesa. La consulta a GitHub es la única que cambia la lista.
import type { EventoGithub } from '../domain/office/engine';
import { entrarRepositorio, retirarRepositorio } from '../domain/office/seguimiento';
import type { DepsOficina } from './dependencias';
import { aplicarCambios, type ProcesarEventoPr } from './procesar-evento-pr';

export const AJUSTE_SEGUIDOS = 'github.seguidos';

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

    /** El repositorio salió del seguimiento: tarjetas cerradas con el motivo, PRs abiertos retirados y el hito. */
    retirar: (repo: string) => {
      const cambios = retirarRepositorio({ prs: almacen.leerPrs(), decisiones: almacen.leerDecisiones() }, repo, ctx());
      aplicarCambios(deps, cambios, {
        tipo: 'github.repositorio_fuera',
        payload: { repo, prsRetirados: (cambios.retirados ?? []).map((p) => p.url), tarjetasCerradas: cambios.decisiones.map((d) => d.id) },
      });
    },

    /** El repositorio entró (o volvió) al seguimiento: un solo hito; sus PRs llegan con la consulta. */
    entrar: (repo: string) => aplicarCambios(deps, entrarRepositorio(repo, ctx()), { tipo: 'github.repositorio_dentro', payload: { repo } }),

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
