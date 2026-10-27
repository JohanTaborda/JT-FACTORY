// Caso de uso: leer GitHub y entregar cada PR al mismo caso de uso que el webhook. Lo usa la
// consulta cada 5 minutos; también corrige el estado si un webhook se pierde. De paso deja en el
// monitor lo que se supo del token: si funciona, si GitHub lo rechaza o si le falta acceso.
// También lleva el seguimiento: solo una lista completa y correcta de GitHub saca repositorios
// (nunca un error de red, un token rechazado, un 403 o una lista vacía).
import { lunesDe } from '@jt/shared';
import { repositoriosQueCambian, repositoriosSeguidos } from '../domain/office/seguimiento';
import type { Almacen } from '../ports/almacen';
import { ErrorAccesoGit, type PuertoGit } from '../ports/git';
import type { Reloj } from '../ports/reloj';
import type { MonitorGithub } from './monitor-github';
import type { ProcesarEventoPr } from './procesar-evento-pr';
import type { SeguimientoRepos } from './seguimiento-repos';

/** Semanas hacia atrás que se leen: alcanzan para "Ritmo de entregas". */
const SEMANAS = 6;

export interface ResultadoSincronizacion {
  repos: number;
  prs: number;
  errores: string[];
  /** Lo que no es un error pero conviene ver en el registro (GITHUB_REPOS, una lista vacía). */
  avisos?: string[];
}

export function crearSincronizarGithub({ git, almacen, reloj, procesar, monitor, seguimiento, lista = [] }: {
  git: PuertoGit; almacen: Almacen; reloj: Reloj; procesar: ProcesarEventoPr; monitor: MonitorGithub;
  seguimiento: SeguimientoRepos;
  /** GITHUB_REPOS: vacía, se siguen todos los repositorios que ve el token. */
  lista?: string[];
}) {
  return async (): Promise<ResultadoSincronizacion> => {
    // La primera vez se carga lo que ya existía, sin llenar Actividad con avisos viejos.
    const prsGuardados = almacen.leerPrs();
    const inicial = prsGuardados.length === 0;
    const lunes = new Date(lunesDe(reloj.ahora()).slice(0, 10) + 'T00:00Z');
    lunes.setUTCDate(lunes.getUTCDate() - 7 * SEMANAS);
    const desde = lunes.toISOString().slice(0, 10) + 'T00:00';

    let vistos: string[];
    try {
      vistos = await git.listarRepos();
    } catch (e) {
      // Un token rechazado no falla en silencio: queda en el monitor y salta su alerta.
      if (!(e instanceof ErrorAccesoGit)) throw e;
      monitor.actualizar({ ...git.token(), estado: e.motivo, ...(e.motivo === 'sin_acceso' ? { sinAcceso: ['la lista de repositorios'] } : {}) });
      return { repos: 0, prs: 0, errores: [e.message] };
    }

    const avisos: string[] = [];
    const { seguidos, noVistos } = repositoriosSeguidos(vistos, lista);
    for (const r of noVistos) avisos.push(`GITHUB_REPOS: el token no ve ${r}; no se sigue.`);
    // Una lista vacía no es motivo para sacar nada: puede ser un token mal configurado.
    const listaValida = vistos.length > 0;
    if (!listaValida) avisos.push('GitHub devolvió 0 repositorios: no se saca ninguno del seguimiento.');

    // Lo que se seguía. La primera vez con esta regla, los repositorios de los PRs guardados.
    const guardados = seguimiento.guardados();
    const antes = guardados ?? [...new Set(prsGuardados.map((p) => p.repo))];
    const { salen, entran } = listaValida ? repositoriosQueCambian(antes, seguidos) : { salen: [], entran: [] };
    // Los que entran o vuelven se cargan como la primera sincronización (sin hitos de PRs viejos).
    const nuevos = new Set(guardados ? entran : []);

    const resultado: ResultadoSincronizacion = { repos: seguidos.length, prs: 0, errores: [], avisos };
    const sinAcceso: string[] = [];
    let invalido = false;
    for (const repo of seguidos) {
      try {
        for (const pr of await git.listarPrs(repo, desde)) {
          procesar({ tipo: 'pr', pr }, { inicial: inicial || nuevos.has(repo) });
          resultado.prs++;
        }
      } catch (e) {
        resultado.errores.push(`${repo}: ${e instanceof Error ? e.message : String(e)}`);
        if (e instanceof ErrorAccesoGit && e.motivo === 'sin_acceso') sinAcceso.push(repo);
        if (e instanceof ErrorAccesoGit && e.motivo === 'invalido') { invalido = true; break; }
      }
    }

    // El seguimiento solo cambia con una lista completa y un token que funciona.
    // Cada cambio es un solo evento por consulta (una línea en Actividad con la lista).
    if (listaValida && !invalido) {
      seguimiento.retirar(salen);
      seguimiento.entrar([...nuevos]);
      seguimiento.noVistos(noVistos);
      seguimiento.guardar(seguidos);
    }

    const token = git.token();
    if (invalido) monitor.actualizar({ huella: token.huella, estado: 'invalido' });
    else if (sinAcceso.length) monitor.actualizar({ huella: token.huella, estado: 'sin_acceso', sinAcceso });
    else monitor.actualizar({ ...token, estado: 'ok' });
    return resultado;
  };
}
