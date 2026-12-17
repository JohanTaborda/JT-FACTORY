// Motor de la oficina: traduce los eventos reales en estado (sección "Motor de la oficina").
// Es puro: recibe el estado y un evento, y devuelve los cambios que hay que guardar y enviar.
// Escucha GitHub (PRs y CI) y revisa las reglas de alerta; los carriles y Sentry llegan en sus fases.
import type { Alertas, Decision, EstadoCi, LineaActividad, MensajeMundo, PullRequest } from '@jt/shared';
import { corridaDeRama } from '../carriles/pasos';
import { decisionAlerta, decisionDelPr, decisionRevisarPr, masUrgente, ultimaAlerta } from '../decisions';
import { alertaRespaldo, type EstadoRespaldo } from '../respaldos';
import { ELECCION_FUERA_DE_SEGUIMIENTO } from './seguimiento';
import {
  alertaAccesoClaude, alertaAccesoGithub, alertaPrsEstancados, alertaTokenPorVencer, alertaUsoPlan, CLAVES_ALERTA, prioridadRevisarPr,
  vuelveAlerta, type AccesoClaude, type AccesoGithub, type AlertaCalculada,
} from './alerts';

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
  /** PRs que se quitan de la base (los abiertos de un repositorio que salió del seguimiento). */
  retirados?: Pick<PullRequest, 'repo' | 'numero' | 'url'>[];
}

const sinCambios = (): Cambios => ({ prs: [], decisiones: [], mensajes: [], actividad: [] });
const mismoPr = (a: Pick<PullRequest, 'repo' | 'numero'>) => (b: Pick<PullRequest, 'repo' | 'numero'>) => a.repo === b.repo && a.numero === b.numero;

export function procesarEventoGithub(estado: EstadoOficina, evento: EventoGithub, ctx: Contexto): Cambios {
  return evento.tipo === 'pr' ? procesarPr(estado, evento.pr, ctx) : procesarCi(estado, evento, ctx);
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
  ciEnRojo(c, pr, previo, ctx);

  if (pr.estado === 'abierto') {
    // La tarjeta llega si no hay una pendiente y el PR es nuevo para la bandeja: no tenía tarjeta,
    // o la archivada recibió commits nuevos, se reabrió o dejó de ser borrador.
    // También vuelve si su tarjeta se cerró porque el repositorio salió del seguimiento y volvió.
    const vuelve = !decision
      || (decision.estado !== 'pendiente' && decision.eleccion === ELECCION_FUERA_DE_SEGUIMIENTO)
      || (decision.estado !== 'pendiente' && !!previo && (previo.sha !== pr.sha || previo.estado !== 'abierto' || !!previo.borrador));
    if (!pr.borrador && vuelve) {
      const nueva = decisionRevisarPr(pr, ctx.nuevoId(), ctx.ahora, prioridadRevisarPr(pr, ctx.ahora, ctx.alertas));
      c.decisiones.push(nueva);
      c.mensajes.push({ tipo: 'decision.nueva', decision: nueva });
      // El cliente anota esta línea al recibir decision.nueva; aquí solo se guarda para la foto.
      if (!ctx.inicial) c.actividad.push({ fecha: ctx.ahora, areaId: nueva.areaOrigenId, texto: `Llegó a la bandeja: ${nueva.titulo}`, etiqueta: 'DECISIÓN' });
    }
  } else if (decision?.estado === 'pendiente') {
    // Fusionado o cerrado en GitHub: su condición desapareció por un evento real, así que la
    // tarjeta queda cerrada (resuelta y archivada son solo elecciones de Johan en la bandeja).
    const fusionado = pr.estado === 'fusionado';
    const eleccion = fusionado ? 'fusionado_en_github' : 'cerrado_en_github';
    const resultado = fusionado ? 'Fusionado en GitHub.' : 'Cerrado en GitHub sin fusionar.';
    c.decisiones.push({ ...decision, estado: 'cerrada', eleccion, resueltaEn: ctx.ahora, resultado });
    c.mensajes.push({ tipo: 'decision.resuelta', id: decision.id, estado: 'cerrada', eleccion, resultado, resueltaEn: ctx.ahora });
  }

  if (hito && !ctx.inicial) c.mensajes.push({ tipo: 'notificacion', areaId: 'devsecops', texto: hito });
  return c;
}

function procesarCi(estado: EstadoOficina, evento: Extract<EventoGithub, { tipo: 'ci' }>, ctx: Contexto): Cambios {
  const c = sinCambios();
  for (const p of estado.prs) {
    if (p.repo !== evento.repo || p.sha !== evento.sha || p.estado !== 'abierto' || p.ci === evento.ci) continue;
    const pr = { ...p, ci: evento.ci };
    c.prs.push(pr);
    c.mensajes.push({ tipo: 'pr.actualizado', pr });
    ciEnRojo(c, pr, p, ctx);
  }
  return c;
}

/**
 * El CI de un PR abierto pasa a rojo: hito IMPORTANTE en Actividad y aviso. La marca roja de su
 * tarjeta la pone la interfaz con el PR. En la fase 11, además, la corrida vuelve a Desarrollo.
 */
function ciEnRojo(c: Cambios, pr: PullRequest, previo: PullRequest | undefined, ctx: Contexto) {
  if (ctx.inicial || pr.estado !== 'abierto' || pr.ci !== 'rojo' || previo?.ci === 'rojo') return;
  const texto = `CI en rojo en el PR #${pr.numero} de ${pr.repo}: «${pr.titulo}».`;
  c.actividad.push({ fecha: ctx.ahora, areaId: 'devsecops', etiqueta: 'IMPORTANTE', texto });
  c.mensajes.push({ tipo: 'notificacion', areaId: 'devsecops', etiqueta: 'IMPORTANTE', texto });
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
  // El PR de una corrida se reconoce por su rama (feature/corrida-7-…).
  const corridaId = previo?.corridaId ?? corridaDeRama(r.rama);
  if (corridaId) pr.corridaId = corridaId;
  if (r.fusionado) pr.fusionado = r.fusionado;
  if (r.cerrado) pr.cerrado = r.cerrado;
  return pr;
}

/** Fuentes de la fase 9: el token de Claude y el uso del plan de la semana. Sin dato, no se tocan sus alertas. */
export interface OtrasFuentes {
  claude?: AccesoClaude | null;
  usoPlan?: { porcentaje: number; semana: string } | null;
  /** El último respaldo nocturno de la base; sin dato (nunca ha corrido) no se toca su alerta. */
  respaldo?: EstadoRespaldo | null;
}

/**
 * Revisión periódica (cada minuto y después de cada consulta a GitHub): sube a prioridad alta las
 * tarjetas de PRs que pasaron el umbral de días y concilia las alertas de la bandeja. `github` es
 * lo que se sabe del token; sin ese dato (sin token o antes de la primera consulta) no se tocan
 * sus alertas.
 */
export function revisarAlertas(estado: EstadoOficina, ctx: Contexto, github?: AccesoGithub | null, otras: OtrasFuentes = {}): Cambios {
  const c = sinCambios();
  conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.prsEstancados, alertaPrsEstancados(estado.prs, ctx.ahora, ctx.alertas), ctx,
    'Ya no hay PRs estancados: se fusionaron, se cerraron, pasaron a borrador o su repositorio salió del seguimiento.');
  if (github) {
    conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.accesoGithub, alertaAccesoGithub(github), ctx, 'El token de GitHub volvió a funcionar.');
    conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.venceGithub, alertaTokenPorVencer('github', github, ctx.ahora, ctx.alertas), ctx,
      'El token de GitHub se renovó: ya no vence pronto.');
  }
  const { claude, usoPlan, respaldo } = otras;
  if (claude) {
    if (claude.estado !== 'revisando') {
      conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.accesoClaude, alertaAccesoClaude(claude), ctx, 'El token de Claude volvió a funcionar.');
    }
    conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.venceClaude, alertaTokenPorVencer('claude', claude, ctx.ahora, ctx.alertas), ctx,
      'El token de Claude se renovó: ya no vence pronto.');
  }
  if (usoPlan) {
    conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.usoPlan, alertaUsoPlan(usoPlan.porcentaje, usoPlan.semana, ctx.alertas), ctx,
      'El uso del plan volvió por debajo del aviso.');
  }
  if (respaldo) {
    conciliarAlerta(c, estado.decisiones, CLAVES_ALERTA.respaldo, alertaRespaldo(respaldo, ctx.alertas), ctx, 'El respaldo nocturno volvió a funcionar.');
  }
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

/**
 * Lleva una alerta de la bandeja al estado que dicen las reglas:
 * - Sin alerta previa, o la última quedó cerrada: llega una nueva.
 * - La última fue archivada o atendida: vuelve solo si la condición trae algo nuevo.
 * - Está pendiente: se actualiza si cambió (por ejemplo, otro PR en la lista).
 * - La condición desapareció por un evento real: la pendiente queda cerrada, con el motivo.
 */
function conciliarAlerta(c: Cambios, decisiones: Decision[], clave: string, alerta: AlertaCalculada | null, ctx: Contexto, motivoCierre: string) {
  const ultima = ultimaAlerta(decisiones, clave);
  if (!alerta) {
    if (ultima?.estado !== 'pendiente') return;
    c.decisiones.push({ ...ultima, estado: 'cerrada', resueltaEn: ctx.ahora, resultado: motivoCierre });
    c.mensajes.push({ tipo: 'decision.resuelta', id: ultima.id, estado: 'cerrada', resultado: motivoCierre, resueltaEn: ctx.ahora });
    return;
  }
  if (ultima?.estado === 'pendiente') {
    const actual = decisionAlerta(alerta, ultima.id, ultima.creada);
    if (JSON.stringify(actual) === JSON.stringify(ultima)) return;
    c.decisiones.push(actual);
    c.mensajes.push({ tipo: 'decision.actualizada', decision: actual });
    return;
  }
  if (ultima && ultima.estado !== 'cerrada' && !vuelveAlerta(ultima.alerta, alerta)) return;
  const nueva = decisionAlerta(alerta, ctx.nuevoId(), ctx.ahora);
  c.decisiones.push(nueva);
  c.mensajes.push({ tipo: 'decision.nueva', decision: nueva });
  c.actividad.push({ fecha: ctx.ahora, areaId: nueva.areaOrigenId, texto: `Llegó a la bandeja: ${nueva.titulo}`, etiqueta: 'DECISIÓN' });
}
