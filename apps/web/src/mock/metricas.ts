// Cálculo de las métricas de la barra superior a partir de los datos (sección "Motor de la
// oficina"). En la Etapa A lo hace la fuente de ejemplo cada vez que cambia algo; en la
// Etapa B lo hace el motor en el servidor con los datos reales.
import type { Corrida, Decision, Hallazgo, IssueSentry, Metricas, PullRequest } from '@jt/shared';
import { ahora, horasDesde, lunesDe } from '@jt/shared';
import { CICLO_SEMANA_HORAS } from './fabrica';

/** Tope de tokens de la semana (de ejemplo): el uso del plan es el consumo frente a él. */
export const TOPE_TOKENS_SEMANA = 4_200_000;

export interface DatosMetricas {
  corridas: Corrida[];
  prs: PullRequest[];
  issues: IssueSentry[];
  hallazgos: Hallazgo[];
  decisiones: Decision[];
}

export function calcularMetricas({ corridas, prs, issues, hallazgos, decisiones }: DatosMetricas): Metricas {
  const lunes = lunesDe(ahora());
  const porRevisar = prs.filter((p) => p.estado === 'abierto' && p.ci === 'verde');
  const abiertos = issues.filter((i) => i.estado === 'abierto');
  const hallazgosAbiertos = hallazgos.filter((h) => h.estado === 'nuevo' || h.estado === 'por_confirmar' || h.estado === 'aprobado');
  const tokens = corridas.reduce((t, c) => t + c.tokens, 0);
  return {
    fecha: ahora(),
    corridasEnCurso: corridas.filter((c) => c.estado === 'en_curso').length,
    corridasEnCola: corridas.filter((c) => c.estado === 'en_cola').length,
    prsPorRevisar: porRevisar.length,
    prMasAntiguoDias: Math.floor(Math.max(0, ...porRevisar.map((p) => horasDesde(p.abierto))) / 24),
    entregadoSemana: prs.filter((p) => p.estado === 'fusionado' && (p.fusionado ?? '') >= lunes).length,
    erroresProduccion: abiertos.filter((i) => i.sobreUmbral).length,
    // Usuarios de los issues que cuentan como error en producción (los que superan el umbral).
    usuariosAfectados24h: abiertos.filter((i) => i.sobreUmbral).reduce((t, i) => t + i.usuarios24h, 0),
    hallazgosAbiertos: hallazgosAbiertos.length,
    hallazgosCriticos: hallazgosAbiertos.filter((h) => h.severidad === 'critica').length,
    usoPlanSemana: Math.min(100, Math.round((tokens / TOPE_TOKENS_SEMANA) * 100)),
    esperanAJohan: decisiones.filter((d) => d.estado === 'pendiente').length,
    tiempoCicloHoras: CICLO_SEMANA_HORAS,
  };
}
