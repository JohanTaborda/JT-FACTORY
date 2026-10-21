// Reglas de alerta sobre datos reales (sección "Reglas de alerta"): sin azar ni eventos
// inventados. Los umbrales vienen de data/alertas.json.
import type { Alertas, Corrida, Decision, FuentesPendientes, Metricas, Nivel, Niveles, PullRequest } from '@jt/shared';
import { horasEntre } from '@jt/shared';
import { porRevisar } from './metrics';

/** Un PR que lleva más de `prMaxDias` esperando: Juan lo sube en la bandeja. */
export const prioridadRevisarPr = (pr: PullRequest, ahora: string, a: Alertas): Decision['prioridad'] =>
  horasEntre(pr.abierto, ahora) > a.prMaxDias * 24 ? 'alta' : 'media';

export interface DatosNiveles {
  metricas: Metricas;
  prs: PullRequest[];
  decisiones: Decision[];
  corridas: Corrida[];
}

/**
 * Color de cada contador (tabla de "Interfaz de usuario"). Un contador sin fuente conectada nunca
 * se colorea: muestra "—".
 */
export function calcularNiveles({ metricas: m, prs, decisiones, corridas }: DatosNiveles, ahora: string, a: Alertas, pendientes: FuentesPendientes): Niveles {
  const rojoSi = (condicion: boolean): Nivel => (condicion ? 'rojo' : null);
  const colaHoras = Math.max(0, ...corridas.filter((c) => c.estado === 'en_cola').map((c) => horasEntre(c.inicio, ahora)));
  const pendientesJohan = decisiones.filter((d) => d.estado === 'pendiente');
  const esperaUrgente = pendientesJohan.some((d) => d.prioridad === 'urgente' || horasEntre(d.creada, ahora) > a.decisionMaxHoras);
  const niveles: Niveles = {
    fecha: null,                                                                        // nunca
    curso: rojoSi(colaHoras > a.colaMaxHoras),                                          // hay cola por más de un día
    prs: rojoSi(porRevisar(prs).some((p) => horasEntre(p.abierto, ahora) > a.prMaxDias * 24)), // alguno lleva más de 2 días
    entregado: null,                                                                    // nunca: es tu ritmo
    errores: rojoSi(m.erroresProduccion > 0),                                           // hay uno sobre el umbral
    hallazgos: rojoSi(m.hallazgosCriticos > 0),                                         // hay alguno crítico
    uso: rojoSi(m.usoPlanSemana > a.usoPlanAviso),                                      // pasa del 80 %
    esperan: esperaUrgente ? 'rojo' : pendientesJohan.length ? 'ambar' : null,          // urgente o con más de 24 h
  };
  for (const id of Object.keys(pendientes) as (keyof Niveles)[]) niveles[id] = null;
  return niveles;
}
