// Tipos de decisión, sus opciones y el orden de Juan (sección "Bandeja de decisiones").
import type { Decision, PullRequest } from '@jt/shared';

const PESO: Record<Decision['prioridad'], number> = { urgente: 0, alta: 1, media: 2, baja: 3 };

/** Decisiones pendientes en el orden de Juan: prioridad y, dentro de ella, la que más lleva esperando. */
export const ordenarDecisiones = (ds: Decision[]) =>
  ds.filter((d) => d.estado === 'pendiente').sort((a, b) => PESO[a.prioridad] - PESO[b.prioridad] || a.creada.localeCompare(b.creada));

/** ¿`a` es más urgente que `b`? */
export const masUrgente = (a: Decision['prioridad'], b: Decision['prioridad']) => PESO[a] < PESO[b];

/**
 * Opciones de "Revisar PR" en la fase 7. "Ver en GitHub" es un enlace, no una opción. Fusionar
 * queda deshabilitado en la interfaz: el token es de solo lectura (la escritura llega en la fase 11).
 */
export const OPCIONES_REVISAR_PR: Decision['opciones'] = [
  { id: 'fusionar', texto: 'Fusionar', accion: 'aprobar_paso' },
  { id: 'archivar', texto: 'Archivar', accion: 'archivar' },
];

export function decisionRevisarPr(pr: PullRequest, id: string, creada: string, prioridad: Decision['prioridad']): Decision {
  return {
    id,
    tipo: 'revisar_pr',
    titulo: `PR #${pr.numero}: ${pr.titulo}`,
    contexto: `${pr.repo} · ${pr.rama}`,
    areaOrigenId: 'devsecops',
    prUrl: pr.url,
    opciones: OPCIONES_REVISAR_PR.map((o) => ({ ...o })),
    prioridad,
    estado: 'pendiente',
    creada,
  };
}

/** La decisión "Revisar PR" más reciente de un PR, si hay. */
export const decisionDelPr = (decisiones: Decision[], pr: Pick<PullRequest, 'url'>) =>
  decisiones.filter((d) => d.tipo === 'revisar_pr' && d.prUrl === pr.url).sort((a, b) => b.creada.localeCompare(a.creada))[0];
