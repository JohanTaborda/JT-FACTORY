// Caso de uso: leer GitHub y entregar cada PR al mismo caso de uso que el webhook. Lo usa la
// consulta cada 5 minutos; también corrige el estado si un webhook se pierde.
import { lunesDe } from '@jt/shared';
import type { Almacen } from '../ports/almacen';
import type { PuertoGit } from '../ports/git';
import type { Reloj } from '../ports/reloj';
import type { ProcesarEventoPr } from './procesar-evento-pr';

/** Semanas hacia atrás que se leen: alcanzan para "Ritmo de entregas". */
const SEMANAS = 6;

export interface ResultadoSincronizacion {
  repos: number;
  prs: number;
  errores: string[];
}

export function crearSincronizarGithub({ git, almacen, reloj, procesar }: {
  git: PuertoGit; almacen: Almacen; reloj: Reloj; procesar: ProcesarEventoPr;
}) {
  return async (): Promise<ResultadoSincronizacion> => {
    // La primera vez se carga lo que ya existía, sin llenar Actividad con avisos viejos.
    const inicial = almacen.leerPrs().length === 0;
    const lunes = new Date(lunesDe(reloj.ahora()).slice(0, 10) + 'T00:00Z');
    lunes.setUTCDate(lunes.getUTCDate() - 7 * SEMANAS);
    const desde = lunes.toISOString().slice(0, 10) + 'T00:00';

    const repos = await git.listarRepos();
    const resultado: ResultadoSincronizacion = { repos: repos.length, prs: 0, errores: [] };
    for (const repo of repos) {
      try {
        for (const pr of await git.listarPrs(repo, desde)) {
          procesar({ tipo: 'pr', pr }, { inicial });
          resultado.prs++;
        }
      } catch (e) {
        resultado.errores.push(`${repo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return resultado;
  };
}
