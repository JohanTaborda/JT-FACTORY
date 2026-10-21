// Motor de la oficina: traduce los eventos reales en estado (sección "Motor de la oficina").
// Es puro: recibe el estado y un evento, y devuelve los cambios que hay que guardar y enviar.
// En la fase 7 solo escucha GitHub; los carriles y Sentry llegan en sus fases.
import type { Alertas, Decision, EstadoCi, LineaActividad, MensajeMundo, PullRequest } from '@jt/shared';
import { decisionDelPr, decisionRevisarPr, masUrgente } from '../decisions';
import { prioridadRevisarPr } from './alerts';

/** Un PR tal como lo trae GitHub (consulta o webhook), con fechas ya en hora de Bogotá. */
export interface PrRemoto {
  repo: string;
  numero: number;
  titulo: string;
  url: string;
  rama: string;
  sha: string;
  borrador: boolean;
  estado: 'abierto' | 'fusionado' | 'cerrado';
  /** Sin dato (por ejemplo, un webhook de PR): se conserva el del mismo commit. */
  ci?: EstadoCi;
  abierto: string;
  fusionado?: string;
  cerrado?: string;
}

export type EventoGithub =
  | { tipo: 'pr'; pr: PrRemoto }
  /** Terminó o empezó una ejecución de GitHub Actions sobre un commit. */
  | { tipo: 'ci'; repo: string; sha: string; ci: EstadoCi };

export interface EstadoOficina {
  prs: PullRequest[];
  decisiones: Decision[];
}

export interface Contexto {
  ahora: string;
  alertas: Alertas;
  nuevoId: () => string;
  /** Primera sincronización: se carga lo que ya existía, sin llenar Actividad. */
  inicial?: boolean;
}

/** Lo que cambió: PRs y decisiones para guardar, mensajes para el navegador y líneas de Actividad. */
export interface Cambios {
  prs: PullRequest[];
  decisiones: Decision[];
  mensajes: MensajeMundo[];
  actividad: Omit<LineaActividad, 'id'>[];
}

const sinCambios = (): Cambios => ({ prs: [], decisiones: [], mensajes: [], actividad: [] });
const mismoPr = (a: Pick<PullRequest, 'repo' | 'numero'>) => (b: Pick<PullRequest, 'repo' | 'numero'>) => a.repo === b.repo && a.numero === b.numero;

export function procesarEventoGithub(estado: EstadoOficina, evento: EventoGithub, ctx: Contexto): Cambios {
  return evento.tipo === 'pr' ? procesarPr(estado, evento.pr, ctx) : procesarCi(estado, evento);
}

function procesarPr(estado: EstadoOficina, remoto: PrRemoto, ctx: Contexto): Cambios {
  const previo = estado.prs.find(mismoPr(remoto));
  const pr = aPullRequest(remoto, previo);
  if (previo && JSON.stringify(previo) === JSON.stringify(pr)) return sinCambios();

  const c = sinCambios();
  c.prs.push(pr);
  c.mensajes.push({ tipo: 'pr.actualizado', pr });
  const decision = decisionDelPr(estado.decisiones, pr);

  // Hito de Actividad: un PR abierto o fusionado (cerrar sin fusionar no es un hito).
  let hito: string | null = null;
  if (pr.estado === 'abierto' && previo?.estado !== 'abierto') hito = `PR #${pr.numero} abierto en ${pr.repo}: «${pr.titulo}».`;
  if (pr.estado === 'fusionado' && previo?.estado !== 'fusionado') hito = `PR #${pr.numero} fusionado en ${pr.repo}: «${pr.titulo}».`;
  if (hito && !ctx.inicial) c.actividad.push({ fecha: ctx.ahora, areaId: 'devsecops', texto: hito });

  if (pr.estado === 'abierto') {
    // La tarjeta llega si no hay una pendiente y el PR es nuevo para la bandeja: no tenía tarjeta,
    // o la archivada recibió commits nuevos, se reabrió o dejó de ser borrador.
    const vuelve = !decision
      || (decision.estado !== 'pendiente' && !!previo && (previo.sha !== pr.sha || previo.estado !== 'abierto' || !!previo.borrador));
    if (!pr.borrador && vuelve) {
      const nueva = decisionRevisarPr(pr, ctx.nuevoId(), ctx.ahora, prioridadRevisarPr(pr, ctx.ahora, ctx.alertas));
      c.decisiones.push(nueva);
      c.mensajes.push({ tipo: 'decision.nueva', decision: nueva });
      // El cliente anota esta línea al recibir decision.nueva; aquí solo se guarda para la foto.
      if (!ctx.inicial) c.actividad.push({ fecha: ctx.ahora, areaId: nueva.areaOrigenId, texto: `Llegó a la bandeja: ${nueva.titulo}`, etiqueta: 'DECISIÓN' });
    }
  } else if (decision?.estado === 'pendiente') {
    // Fusionado o cerrado en GitHub: la tarjeta se cierra sola, porque Johan ya decidió allá.
    const fusionado = pr.estado === 'fusionado';
    const eleccion = fusionado ? 'fusionado_en_github' : 'cerrado_en_github';
    c.decisiones.push({ ...decision, estado: fusionado ? 'resuelta' : 'archivada', eleccion, resueltaEn: ctx.ahora });
    c.mensajes.push({ tipo: 'decision.resuelta', id: decision.id, eleccion, accion: fusionado ? 'aprobar_paso' : 'archivar' });
  }

  if (hito && !ctx.inicial) c.mensajes.push({ tipo: 'notificacion', areaId: 'devsecops', texto: hito });
  return c;
}

function procesarCi(estado: EstadoOficina, evento: Extract<EventoGithub, { tipo: 'ci' }>): Cambios {
  const c = sinCambios();
  for (const p of estado.prs) {
    if (p.repo !== evento.repo || p.sha !== evento.sha || p.estado !== 'abierto' || p.ci === evento.ci) continue;
    const pr = { ...p, ci: evento.ci };
    c.prs.push(pr);
    c.mensajes.push({ tipo: 'pr.actualizado', pr });
  }
  return c;
}

/**
 * Convierte el PR de GitHub al de la fábrica. Sin dato de CI conserva el del mismo commit; si no
 * lo hay, un PR abierto queda en curso y uno cerrado, sin CI (no se consulta Actions para él).
 */
function aPullRequest(r: PrRemoto, previo?: PullRequest): PullRequest {
  const ci = r.ci ?? (previo && previo.sha === r.sha ? previo.ci : r.estado === 'abierto' ? 'pendiente' : 'sin_ci');
  const pr: PullRequest = {
    numero: r.numero, titulo: r.titulo, repo: r.repo, url: r.url, rama: r.rama,
    estado: r.estado, ci, abierto: r.abierto, borrador: r.borrador, sha: r.sha,
  };
  if (previo?.corridaId) pr.corridaId = previo.corridaId;
  if (r.fusionado) pr.fusionado = r.fusionado;
  if (r.cerrado) pr.cerrado = r.cerrado;
  return pr;
}

/** Revisión periódica: sube a prioridad alta las tarjetas de PRs que pasaron el umbral de días. */
export function revisarAlertas(estado: EstadoOficina, ctx: Contexto): Cambios {
  const c = sinCambios();
  for (const d of estado.decisiones) {
    if (d.tipo !== 'revisar_pr' || d.estado !== 'pendiente') continue;
    const pr = estado.prs.find((p) => p.url === d.prUrl);
    if (!pr || pr.estado !== 'abierto') continue;
    const prioridad = prioridadRevisarPr(pr, ctx.ahora, ctx.alertas);
    if (!masUrgente(prioridad, d.prioridad)) continue;
    const decision = { ...d, prioridad };
    c.decisiones.push(decision);
    c.mensajes.push({ tipo: 'decision.actualizada', decision });
  }
  return c;
}
