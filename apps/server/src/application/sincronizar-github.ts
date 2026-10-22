// Caso de uso: leer GitHub y entregar cada PR al mismo caso de uso que el webhook. Lo usa la
// consulta cada 5 minutos; también corrige el estado si un webhook se pierde. De paso deja en el
// monitor lo que se supo del token: si funciona, si GitHub lo rechaza o si le falta acceso.
import { lunesDe } from '@jt/shared';
import type { Almacen } from '../ports/almacen';
import { ErrorAccesoGit, type PuertoGit } from '../ports/git';
import type { Reloj } from '../ports/reloj';
import type { MonitorGithub } from './monitor-github';
import type { ProcesarEventoPr } from './procesar-evento-pr';

/** Semanas hacia atrás que se leen: alcanzan para "Ritmo de entregas". */
const SEMANAS = 6;

export interface ResultadoSincronizacion {
  repos: number;
  prs: number;
  errores: string[];
}

export function crearSincronizarGithub({ git, almacen, reloj, procesar, monitor }: {
  git: PuertoGit; almacen: Almacen; reloj: Reloj; procesar: ProcesarEventoPr; monitor: MonitorGithub;
}) {
  return async (): Promise<ResultadoSincronizacion> => {
    // La primera vez se carga lo que ya existía, sin llenar Actividad con avisos viejos.
    const inicial = almacen.leerPrs().length === 0;
    const lunes = new Date(lunesDe(reloj.ahora()).slice(0, 10) + 'T00:00Z');
    lunes.setUTCDate(lunes.getUTCDate() - 7 * SEMANAS);
    const desde = lunes.toISOString().slice(0, 10) + 'T00:00';

    let repos: string[];
    try {
      repos = await git.listarRepos();
    } catch (e) {
      // Un token rechazado no falla en silencio: queda en el monitor y salta su alerta.
      if (!(e instanceof ErrorAccesoGit)) throw e;
      monitor.actualizar({ ...git.token(), estado: e.motivo, ...(e.motivo === 'sin_acceso' ? { sinAcceso: ['la lista de repositorios'] } : {}) });
      return { repos: 0, prs: 0, errores: [e.message] };
    }

    const resultado: ResultadoSincronizacion = { repos: repos.length, prs: 0, errores: [] };
    const sinAcceso: string[] = [];
    let invalido = false;
    for (const repo of repos) {
      try {
        for (const pr of await git.listarPrs(repo, desde)) {
          procesar({ tipo: 'pr', pr }, { inicial });
          resultado.prs++;
        }
      } catch (e) {
        resultado.errores.push(`${repo}: ${e instanceof Error ? e.message : String(e)}`);
        if (e instanceof ErrorAccesoGit && e.motivo === 'sin_acceso') sinAcceso.push(repo);
        if (e instanceof ErrorAccesoGit && e.motivo === 'invalido') { invalido = true; break; }
      }
    }
    const token = git.token();
    if (invalido) monitor.actualizar({ huella: token.huella, estado: 'invalido' });
    else if (sinAcceso.length) monitor.actualizar({ huella: token.huella, estado: 'sin_acceso', sinAcceso });
    else monitor.actualizar({ ...token, estado: 'ok' });
    return resultado;
  };
}
