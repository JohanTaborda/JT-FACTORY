// Consultas: la foto completa de la oficina (GET /api/estado), los contadores (GET /api/metricas)
// y el historial de decisiones (GET /api/historial).
import type { Alertas, FotoServidor, Metricas, Niveles } from '@jt/shared';
import { calcularNiveles } from '../domain/office/alerts';
import { calcularMetricas, FUENTES_PENDIENTES, ritmoEntregas } from '../domain/office/metrics';
import type { Almacen } from '../ports/almacen';
import type { DepsConsultas } from './dependencias';

const MAX_ACTIVIDAD = 80;
/** Decisiones del historial que van en la foto y en GET /api/historial. */
const MAX_HISTORIAL = 200;

/** Métricas y niveles con el estado guardado ahora. */
export function estadoContadores(almacen: Almacen, ahora: string, alertas: Alertas): { metricas: Metricas; niveles: Niveles } {
  const prs = almacen.leerPrs();
  const decisiones = almacen.leerDecisiones();
  const metricas = calcularMetricas({ prs, decisiones }, ahora);
  const niveles = calcularNiveles({ metricas, prs, decisiones, corridas: [] }, ahora, alertas, FUENTES_PENDIENTES);
  return { metricas, niveles };
}

export function crearConsultas({ almacen, reloj, alertas, costos, servidor }: DepsConsultas) {
  return {
    metricas: () => ({ ...estadoContadores(almacen, reloj.ahora(), alertas), pendientes: FUENTES_PENDIENTES }),

    /** Historial global: resueltas y archivadas por Johan, y cerradas por un evento real. */
    historial: () => ({ decisiones: almacen.leerHistorial(MAX_HISTORIAL) }),

    foto: (): FotoServidor => {
      const ahora = reloj.ahora();
      const prs = almacen.leerPrs();
      return {
        servidor: servidor(),
        ...estadoContadores(almacen, ahora, alertas),
        pendientes: FUENTES_PENDIENTES,
        alertas,
        costos,
        ritmo: ritmoEntregas(prs, ahora),
        prs,
        issues: [],
        decisiones: [...almacen.leerDecisiones().filter((d) => d.estado === 'pendiente'), ...almacen.leerHistorial(MAX_HISTORIAL)],
        actividad: almacen.leerActividad(MAX_ACTIVIDAD),
        corridas: [],
        hallazgos: [],
        peticiones: [],
        repos: [],
        ahora: {},
      };
    },
  };
}
