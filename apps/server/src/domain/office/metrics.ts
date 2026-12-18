// Contadores de la barra superior, calculados con datos reales (sección "Interfaz de usuario").
// GitHub, la bandeja, el uso del plan y la cola de carriles; el resto de fuentes se conecta después.
import type { Corrida, Decision, FuentesPendientes, Metricas, PullRequest, SemanaEntregas } from '@jt/shared';
import { horasEntre, lunesDe } from '@jt/shared';

/** Contadores sin fuente todavía, con la fase en que se conectan: muestran "—". */
export const FUENTES_PENDIENTES: FuentesPendientes = { errores: 13, hallazgos: 13 };

export interface DatosMetricas {
  prs: PullRequest[];
  decisiones: Decision[];
  /** Porcentaje del consumo de la semana frente al tope (ver domain/ia/consumo.ts). */
  usoPlan?: number;
  /** Las corridas abiertas de los carriles (En curso). */
  corridas?: Corrida[];
}

/** PRs que esperan revisión: abiertos y sin borradores, sin importar el CI. */
export const porRevisar = (prs: PullRequest[]) => prs.filter((p) => p.estado === 'abierto' && !p.borrador);

export function calcularMetricas({ prs, decisiones, usoPlan = 0, corridas = [] }: DatosMetricas, ahora: string): Metricas {
  const abiertos = porRevisar(prs);
  const lunes = lunesDe(ahora);
  return {
    fecha: ahora,
    corridasEnCurso: corridas.filter((c) => c.estado === 'en_curso').length,
    corridasEnCola: corridas.filter((c) => c.estado === 'en_cola').length,
    prsPorRevisar: abiertos.length,
    prMasAntiguoDias: Math.floor(Math.max(0, ...abiertos.map((p) => horasEntre(p.abierto, ahora))) / 24),
    entregadoSemana: prs.filter((p) => p.estado === 'fusionado' && (p.fusionado ?? '') >= lunes).length,
    erroresProduccion: 0,
    usuariosAfectados24h: 0,
    hallazgosAbiertos: 0,
    hallazgosCriticos: 0,
    usoPlanSemana: usoPlan,
    esperanAJohan: decisiones.filter((d) => d.estado === 'pendiente').length,
  };
}

/** PRs fusionados en cada una de las `semanas` anteriores a la actual, de la más vieja a la más reciente. */
export function ritmoEntregas(prs: PullRequest[], ahora: string, semanas = 6): SemanaEntregas[] {
  const lunes = lunesDe(ahora).slice(0, 10);
  const inicioDe = (atras: number) => {
    const d = new Date(lunes + 'T00:00Z');
    d.setUTCDate(d.getUTCDate() - 7 * atras);
    return d.toISOString().slice(0, 10);
  };
  return Array.from({ length: semanas }, (_, i) => {
    const inicio = inicioDe(semanas - i);
    const fin = inicioDe(semanas - i - 1);
    const fusionados = prs.filter((p) => p.estado === 'fusionado' && p.fusionado && p.fusionado >= inicio && p.fusionado < fin).length;
    return { inicio, fusionados };
  });
}
