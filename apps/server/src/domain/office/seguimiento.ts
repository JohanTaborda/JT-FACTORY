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

const hito = (c: Cambios, ctx: Contexto, texto: string) => {
  c.actividad.push({ fecha: ctx.ahora, areaId: 'devsecops', texto });
  c.mensajes.push({ tipo: 'notificacion', areaId: 'devsecops', texto });
};

/**
 * Un repositorio salió del seguimiento: sus tarjetas pendientes se cierran con el motivo, sus PRs
 * abiertos (también los borradores) se retiran y queda un hito discreto. Los fusionados y los
 * cerrados se quedan como historia ("Entregado (semana)" no cambia).
 */
export function retirarRepositorio(estado: EstadoOficina, repo: string, ctx: Contexto): Cambios {
  const c: Cambios = { prs: [], decisiones: [], mensajes: [], actividad: [], retirados: [] };
  const deEseRepo = (url?: string) => !!url && url.toLowerCase().startsWith(`https://github.com/${clave(repo)}/`);
  const urlsDelRepo = new Set(estado.prs.filter((p) => clave(p.repo) === clave(repo)).map((p) => p.url));

  const resultado = motivoFueraDeSeguimiento(repo);
  for (const d of estado.decisiones) {
    if (d.estado !== 'pendiente' || !d.prUrl || !(urlsDelRepo.has(d.prUrl) || deEseRepo(d.prUrl))) continue;
    c.decisiones.push({ ...d, estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resueltaEn: ctx.ahora, resultado });
    c.mensajes.push({ tipo: 'decision.resuelta', id: d.id, estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resultado, resueltaEn: ctx.ahora });
  }

  c.retirados = estado.prs
    .filter((p) => clave(p.repo) === clave(repo) && (p.estado === 'abierto' || p.estado === 'cambios'))
    .map(({ repo: r, numero, url }) => ({ repo: r, numero, url }));
  if (c.retirados.length) c.mensajes.push({ tipo: 'prs.retirados', urls: c.retirados.map((p) => p.url) });

  hito(c, ctx, `Repositorio ${repo} fuera de seguimiento`);
  return c;
}

/** Un repositorio entra (o vuelve) al seguimiento: un solo hito discreto; sus PRs se cargan aparte. */
export function entrarRepositorio(repo: string, ctx: Contexto): Cambios {
  const c: Cambios = { prs: [], decisiones: [], mensajes: [], actividad: [] };
  hito(c, ctx, `Repositorio ${repo} en seguimiento`);
  return c;
}
