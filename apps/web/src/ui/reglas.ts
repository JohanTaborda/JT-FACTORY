// Reglas de color de cada contador de la barra superior (tabla de "Interfaz de usuario") y el
// reloj real. En modo real los niveles los calcula el servidor (domain/office/alerts.ts); en
// Demostración, el navegador con las mismas reglas. Los umbrales vienen de data/alertas.json.
import { useEffect, useState } from 'react';
import { ahora, horasDesde } from '@jt/shared';
import { useMundo } from '@/store/mundo';
import type { Contador } from '@/store/ui';

/** Rojo: hay que atenderlo. Ámbar: hay algo pendiente, todavía sin urgencia. */
export type Nivel = 'rojo' | 'ambar' | null;

/** Nivel de cada contador ahora. Cada regla mira solo los datos de su contador. */
export function useNiveles(): Record<Contador, Nivel> {
  const delServidor = useMundo((s) => s.niveles);
  const m = useMundo((s) => s.metricas);
  const a = useMundo((s) => s.alertas);
  // Lo que depende de la hora se calcula fuera del selector: el selector tiene que devolver
  // lo mismo mientras el estado no cambie.
  const corridas = useMundo((s) => s.corridas);
  const decisiones = useMundo((s) => s.decisiones);
  const colaHoras = Math.max(0, ...corridas.filter((c) => c.estado === 'en_cola').map((c) => horasDesde(c.inicio)));
  const pendientes = decisiones.filter((d) => d.estado === 'pendiente');
  const esperaUrgente = pendientes.some((d) => d.prioridad === 'urgente' || horasDesde(d.creada) > a.decisionMaxHoras);
  const rojoSi = (condicion: boolean): Nivel => (condicion ? 'rojo' : null);
  if (delServidor) return delServidor;
  return {
    fecha: null,                                                        // nunca
    curso: rojoSi(colaHoras > a.colaMaxHoras),                          // hay cola por más de un día
    prs: rojoSi(m.prsPorRevisar > 0 && m.prMasAntiguoDias > a.prMaxDias), // alguno lleva más de 2 días
    entregado: null,                                                    // nunca: es tu ritmo
    errores: rojoSi(m.erroresProduccion > 0),                           // hay uno sobre el umbral
    hallazgos: rojoSi(m.hallazgosCriticos > 0),                         // hay alguno crítico
    uso: rojoSi(m.usoPlanSemana > a.usoPlanAviso),                      // pasa del 80 %
    esperan: esperaUrgente ? 'rojo' : pendientes.length ? 'ambar' : null, // urgente o con más de 24 h
  };
}

/** Hora real de Bogotá; se actualiza cada pocos segundos. */
export function useReloj() {
  const [fecha, setFecha] = useState(ahora);
  useEffect(() => {
    const t = setInterval(() => setFecha(ahora()), 5000);
    return () => clearInterval(t);
  }, []);
  return fecha;
}
