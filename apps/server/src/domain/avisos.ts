// Avisos al celular: solo para lo que espera a Johan (decisiones de una corrida, alertas urgentes y
// hallazgos críticos), nunca para la actividad normal. El aviso pasa por el servicio de notificaciones de Apple o de
// Google, así que lleva lo mínimo: el tipo, el título y el id para abrir la tarjeta.
import type { AreaId, Decision, TipoDecision } from '@jt/shared';

export interface Aviso {
  titulo: string;
  cuerpo: string;
  decisionId: string;
  area: AreaId;
}

const TITULOS: Partial<Record<TipoDecision, string>> = {
  preguntas_brief: 'Preguntas del brief',
  aprobar_spec: 'Aprobar spec',
  revisar_pr: 'Revisar PR',
  reintentos_agotados: 'La corrida se detuvo',
  alerta: 'Alerta urgente',
  hallazgo: 'Hallazgo crítico',
};

const LARGO_CUERPO = 120;

export function debeAvisar(d: Decision): boolean {
  // Alertas y hallazgos solo si son urgentes (un hallazgo crítico).
  if (d.tipo === 'alerta' || d.tipo === 'hallazgo') return d.prioridad === 'urgente';
  return d.tipo in TITULOS;
}

export function avisoDe(d: Decision): Aviso {
  const cuerpo = d.titulo.length > LARGO_CUERPO ? `${d.titulo.slice(0, LARGO_CUERPO - 1)}…` : d.titulo;
  return { titulo: TITULOS[d.tipo] ?? 'Te espera una decisión', cuerpo, decisionId: d.id, area: d.areaOrigenId };
}
