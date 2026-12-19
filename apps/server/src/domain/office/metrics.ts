// Contadores de la barra superior, calculados con datos reales (sección "Interfaz de usuario").
// GitHub, la bandeja, el uso del plan y las corridas de los carriles (En curso, tiempo de ciclo y
// pruebas en verde) y los hallazgos de Auditoría; los errores de Sentry llegan en la fase 13.
import type { Corrida, Decision, FuentesPendientes, Hallazgo, Metricas, PullRequest, SemanaEntregas } from '@jt/shared';
import { horasEntre, lunesDe } from '@jt/shared';
import { abiertos as hallazgosAbiertos, criticos as hallazgosCriticos } from '../auditoria';

/** Contadores sin fuente todavía, con la fase en que se conectan: muestran "—". */
export const FUENTES_PENDIENTES: FuentesPendientes = { errores: 13 };

export interface DatosMetricas {
  prs: PullRequest[];
  decisiones: Decision[];
  /** Porcentaje del consumo de la semana frente al tope (ver domain/ia/consumo.ts). */
  usoPlan?: number;
  /** Las corridas abiertas de los carriles (En curso). */
  corridas?: Corrida[];
  /** Los hallazgos de Auditoría (Hallazgos abiertos). */
  hallazgos?: Hallazgo[];
}

/** PRs que esperan revisión: abiertos y sin borradores, sin importar el CI. */
export const porRevisar = (prs: PullRequest[]) => prs.filter((p) => p.estado === 'abierto' && !p.borrador);

export function calcularMetricas({ prs, decisiones, usoPlan = 0, corridas = [], hallazgos = [] }: DatosMetricas, ahora: string): Metricas {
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
    hallazgosAbiertos: hallazgosAbiertos(hallazgos).length,
    hallazgosCriticos: hallazgosCriticos(hallazgos).length,
    usoPlanSemana: usoPlan,
    esperanAJohan: decisiones.filter((d) => d.estado === 'pendiente').length,
    tiempoCicloHoras: tiempoCiclo(corridas, restarDias(ahora, DIAS_HISTORIAL), ahora),
    pruebasVerdePrimera: pruebasVerde(corridas, restarDias(ahora, DIAS_HISTORIAL), ahora),
  };
}

/** Días de historial del tiempo de ciclo y de las pruebas en verde. */
const DIAS_HISTORIAL = 30;

const restarDias = (fecha: string, dias: number) => new Date(Date.parse(`${fecha.slice(0, 16)}Z`) - dias * 86_400_000).toISOString().slice(0, 16);

/** Cuándo quedó listo el PR de la corrida (el paso del PR terminó bien), si ya lo tiene. */
const prListo = (c: Corrida) => c.registro?.find((r) => r.pasoId.endsWith('-pr') && r.resultado === 'ok')?.fin;

/** Promedio de horas del pedido al PR listo de las corridas cuyo PR quedó listo en [desde, hasta). */
export function tiempoCiclo(corridas: Corrida[], desde: string, hasta: string): number | undefined {
  const horas = corridas.flatMap((c) => {
    const listo = prListo(c);
    return listo && listo >= desde && listo < hasta ? [horasEntre(c.inicio, listo)] : [];
  });
  if (!horas.length) return undefined;
  return Math.round((horas.reduce((a, b) => a + b, 0) / horas.length) * 10) / 10;
}

/**
 * Porcentaje de corridas cuya suite de Brayan pasó a la primera, entre las que la corrieron en
 * [desde, hasta). Un error técnico del paso (fallo) no cuenta como prueba en rojo.
 */
export function pruebasVerde(corridas: Corrida[], desde: string, hasta: string): number | undefined {
  const primeras = corridas.flatMap((c) => {
    const primera = c.registro?.find((r) => r.pasoId.endsWith('-suite') && r.resultado !== 'fallo' && r.resultado !== 'omitido');
    return primera && primera.fin >= desde && primera.fin < hasta ? [primera.resultado === 'ok'] : [];
  });
  if (!primeras.length) return undefined;
  return Math.round((primeras.filter(Boolean).length / primeras.length) * 100);
}

/**
 * PRs fusionados en cada una de las `semanas` anteriores a la actual, de la más vieja a la más
 * reciente, con el tiempo de ciclo de la semana si hubo corridas con PR listo.
 */
export function ritmoEntregas(prs: PullRequest[], ahora: string, semanas = 6, corridas: Corrida[] = []): SemanaEntregas[] {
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
    const cicloHoras = tiempoCiclo(corridas, inicio, fin);
    return cicloHoras === undefined ? { inicio, fusionados } : { inicio, fusionados, cicloHoras };
  });
}
