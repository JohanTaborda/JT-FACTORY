// Tipos de decisión, sus opciones y el orden de Juan (sección "Bandeja de decisiones").
import type { Decision, Hallazgo, PullRequest } from '@jt/shared';

const PESO: Record<Decision['prioridad'], number> = { urgente: 0, alta: 1, media: 2, baja: 3 };

/**
 * Decisiones pendientes en el orden de Juan: primero las urgentes, después las de un hallazgo
 * crítico, después alta, media y baja. Dentro de cada grupo, la que más lleva esperando.
 */
export function ordenarDecisiones(ds: Decision[], hallazgos: Pick<Hallazgo, 'id' | 'severidad'>[] = []) {
  const criticos = new Set(hallazgos.filter((h) => h.severidad === 'critica').map((h) => h.id));
  const grupo = (d: Decision) => (d.prioridad === 'urgente' ? 0 : d.hallazgoId && criticos.has(d.hallazgoId) ? 1 : 1 + PESO[d.prioridad]);
  return ds.filter((d) => d.estado === 'pendiente').sort((a, b) => grupo(a) - grupo(b) || a.creada.localeCompare(b.creada));
}

/** ¿`a` es más urgente que `b`? */
export const masUrgente = (a: Decision['prioridad'], b: Decision['prioridad']) => PESO[a] < PESO[b];

/**
 * Opciones de "Revisar PR". "Ver en GitHub" es un enlace, no una opción. Fusionar usa el token de
 * escritura de los agentes (fase 11) y solo funciona con el CI en verde.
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
    ...(pr.corridaId ? { corridaId: pr.corridaId } : {}),
    opciones: OPCIONES_REVISAR_PR.map((o) => ({ ...o })),
    prioridad,
    estado: 'pendiente',
    creada,
  };
}

/** La decisión "Revisar PR" más reciente de un PR, si hay. */
export const decisionDelPr = (decisiones: Decision[], pr: Pick<PullRequest, 'url'>) =>
  decisiones.filter((d) => d.tipo === 'revisar_pr' && d.prUrl === pr.url).sort((a, b) => b.creada.localeCompare(a.creada))[0];

/** Opciones de una alerta: "Ya la atendí" (resuelta) o Archivar. Ninguna vuelve sin un cambio real. */
export const OPCIONES_ALERTA: Decision['opciones'] = [
  { id: 'atender', texto: 'Ya la atendí', accion: 'atender' },
  { id: 'archivar', texto: 'Archivar', accion: 'archivar' },
];

/** Datos de una alerta calculada por las reglas (domain/office/alerts.ts). */
export interface DatosAlerta {
  clave: string;
  condicion: string;
  titulo: string;
  contexto: string;
  prioridad: Decision['prioridad'];
  areaOrigenId: Decision['areaOrigenId'];
  enlaces?: Decision['enlaces'];
}

export function decisionAlerta(a: DatosAlerta, id: string, creada: string): Decision {
  const d: Decision = {
    id,
    tipo: 'alerta',
    titulo: a.titulo,
    contexto: a.contexto,
    areaOrigenId: a.areaOrigenId,
    opciones: OPCIONES_ALERTA.map((o) => ({ ...o })),
    prioridad: a.prioridad,
    estado: 'pendiente',
    creada,
    alerta: { clave: a.clave, condicion: a.condicion },
  };
  if (a.enlaces) d.enlaces = a.enlaces.map((e) => ({ ...e }));
  return d;
}

/** La alerta más reciente con esa clave, si hay (a la misma hora, la pendiente). */
export const ultimaAlerta = (decisiones: Decision[], clave: string) =>
  decisiones
    .filter((d) => d.alerta?.clave === clave)
    .sort((a, b) => b.creada.localeCompare(a.creada) || Number(b.estado === 'pendiente') - Number(a.estado === 'pendiente'))[0];
