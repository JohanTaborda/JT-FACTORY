// Seguimiento de repositorios: cuáles sigue la fábrica (los que ve el token, limitados por
// GITHUB_REPOS) y qué pasa cuando uno sale o vuelve. Que un repositorio salga es un evento real:
// sus tarjetas pendientes se cierran con el motivo y sus PRs abiertos dejan de contar.
import type { Contexto, Cambios, EstadoOficina } from './engine';

/** La elección con la que se cierra una tarjeta cuyo repositorio salió del seguimiento. */
export const ELECCION_FUERA_DE_SEGUIMIENTO = 'fuera_de_seguimiento';

export const motivoFueraDeSeguimiento = (repo: string) => `El repositorio ${repo} ya no está en el seguimiento de la fábrica.`;

const clave = (repo: string) => repo.toLowerCase();
const conjunto = (repos: string[]) => new Set(repos.map(clave));

/**
 * Los repositorios que se siguen: sin lista, todos los que ve el token; con lista, solo los de la
 * lista que el token ve. `noVistos` son los de la lista que el token no ve (se avisan en el registro).
 */
export function repositoriosSeguidos(vistos: string[], lista: string[]): { seguidos: string[]; noVistos: string[] } {
  if (!lista.length) return { seguidos: [...vistos], noVistos: [] };
  const pedidos = conjunto(lista);
  const visibles = conjunto(vistos);
  return {
    seguidos: vistos.filter((r) => pedidos.has(clave(r))),
    noVistos: lista.filter((r) => !visibles.has(clave(r))),
  };
}

/** Los que se seguían y ya no, y los que no se seguían y ahora sí. */
export function repositoriosQueCambian(antes: string[], ahora: string[]): { salen: string[]; entran: string[] } {
  const a = conjunto(antes);
  const b = conjunto(ahora);
  return { salen: antes.filter((r) => !b.has(clave(r))), entran: ahora.filter((r) => !a.has(clave(r))) };
}

/** ¿Las dos listas tienen los mismos repositorios (sin importar orden ni mayúsculas)? */
export function mismosRepositorios(a: string[], b: string[]): boolean {
  const x = conjunto(a);
  const y = conjunto(b);
  return x.size === y.size && [...x].every((r) => y.has(r));
}

const vacios = (): Cambios => ({ prs: [], decisiones: [], mensajes: [], actividad: [] });

/** Un solo hito discreto por cambio de seguimiento, con la lista de repositorios en sus datos. */
const hito = (c: Cambios, ctx: Contexto, texto: string, repositorios: string[]) => {
  c.actividad.push({ fecha: ctx.ahora, areaId: 'devsecops', texto, repositorios });
  c.mensajes.push({ tipo: 'notificacion', areaId: 'devsecops', texto, repositorios });
};

/**
 * Repositorios que salieron del seguimiento en una consulta: sus tarjetas pendientes se cierran una
 * por una con el motivo, sus PRs abiertos (también los borradores) se retiran y queda un solo hito.
 * Los fusionados y los cerrados se quedan como historia ("Entregado (semana)" no cambia).
 */
export function retirarRepositorios(estado: EstadoOficina, repos: string[], ctx: Contexto): Cambios {
  const c: Cambios = { ...vacios(), retirados: [] };
  for (const repo of repos) {
    const deEseRepo = (url: string) => url.toLowerCase().startsWith(`https://github.com/${clave(repo)}/`);
    const urlsDelRepo = new Set(estado.prs.filter((p) => clave(p.repo) === clave(repo)).map((p) => p.url));
    const resultado = motivoFueraDeSeguimiento(repo);
    for (const d of estado.decisiones) {
      if (d.estado !== 'pendiente' || !d.prUrl || !(urlsDelRepo.has(d.prUrl) || deEseRepo(d.prUrl))) continue;
      c.decisiones.push({ ...d, estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resueltaEn: ctx.ahora, resultado });
      c.mensajes.push({ tipo: 'decision.resuelta', id: d.id, estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resultado, resueltaEn: ctx.ahora });
    }
    c.retirados!.push(...estado.prs
      .filter((p) => clave(p.repo) === clave(repo) && (p.estado === 'abierto' || p.estado === 'cambios'))
      .map(({ repo: r, numero, url }) => ({ repo: r, numero, url })));
  }
  if (c.retirados!.length) c.mensajes.push({ tipo: 'prs.retirados', urls: c.retirados!.map((p) => p.url) });
  hito(c, ctx, repos.length === 1 ? `Repositorio ${repos[0]} fuera de seguimiento` : `${repos.length} repositorios fuera de seguimiento`, repos);
  return c;
}

/** Repositorios que entraron (o volvieron) en una consulta: un solo hito; sus PRs se cargan aparte. */
export function entrarRepositorios(repos: string[], ctx: Contexto): Cambios {
  const c = vacios();
  hito(c, ctx, repos.length === 1 ? `Repositorio ${repos[0]} en seguimiento` : `${repos.length} repositorios en seguimiento`, repos);
  return c;
}

/** Repositorios de GITHUB_REPOS que el token no ve: un solo hito con la lista. */
export function avisarNoVistos(repos: string[], ctx: Contexto): Cambios {
  const c = vacios();
  hito(c, ctx, repos.length === 1
    ? `GITHUB_REPOS: el token no ve ${repos[0]}; no se sigue`
    : `GITHUB_REPOS: el token no ve ${repos.length} repositorios; no se siguen`, repos);
  return c;
}
