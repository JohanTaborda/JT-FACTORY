// Consultas: la foto completa de la oficina (GET /api/estado), los contadores (GET /api/metricas)
// y el historial de decisiones (GET /api/historial).
import type { Alertas, ConsumoPlan, FotoServidor, Metricas, Niveles } from '@jt/shared';
import { lunesDe } from '@jt/shared';
import { calcularConsumo } from '../domain/ia/consumo';
import { calcularNiveles } from '../domain/office/alerts';
import { calcularMetricas, FUENTES_PENDIENTES, ritmoEntregas } from '../domain/office/metrics';
import type { Almacen } from '../ports/almacen';
import type { DepsConsultas } from './dependencias';

const MAX_ACTIVIDAD = 80;
/** Decisiones del historial que van en la foto y en GET /api/historial. */
const MAX_HISTORIAL = 200;
/** Corridas cerradas y peticiones que van en la foto. */
const MAX_CORRIDAS_CERRADAS = 30;
/** Corridas cerradas que alcanzan para el tiempo de ciclo y las pruebas en verde (30 días y 6 semanas). */
const MAX_CORRIDAS_HISTORIAL = 300;
const MAX_PETICIONES = 50;
/** Repositorios que sigue la fábrica (el mismo ajuste que guarda la consulta a GitHub). */
export const AJUSTE_SEGUIDOS = 'github.seguidos';
/** Las carpetas locales registradas ("local:<nombre>" → ruta en el PC de Johan). */
export const AJUSTE_LOCALES = 'carpetas.locales';

/** Consumo de la fábrica desde el lunes frente al tope semanal (Uso del plan). */
export const consumoDeLaSemana = (almacen: Almacen, ahora: string, alertas: Alertas): ConsumoPlan =>
  calcularConsumo(almacen.leerConsumo(lunesDe(ahora)), ahora, { tope: alertas.usoPlanTopeSemanal, pausa: alertas.usoPlanPausa });

/** Métricas, niveles y consumo con el estado guardado ahora. */
export function estadoContadores(almacen: Almacen, ahora: string, alertas: Alertas): { metricas: Metricas; niveles: Niveles; consumo: ConsumoPlan } {
  const prs = almacen.leerPrs();
  const decisiones = almacen.leerDecisiones();
  const corridas = almacen.leerCorridas(MAX_CORRIDAS_HISTORIAL);
  const consumo = consumoDeLaSemana(almacen, ahora, alertas);
  const metricas = calcularMetricas({ prs, decisiones, usoPlan: consumo.porcentaje, corridas, hallazgos: almacen.leerHallazgos() }, ahora);
  const niveles = calcularNiveles({ metricas, prs, decisiones, corridas }, ahora, alertas, FUENTES_PENDIENTES);
  return { metricas, niveles, consumo };
}

/** Lo que va en metricas.actualizadas (sin el consumo, que tiene su propio mensaje). */
export function contadores(almacen: Almacen, ahora: string, alertas: Alertas): { metricas: Metricas; niveles: Niveles } {
  const { metricas, niveles } = estadoContadores(almacen, ahora, alertas);
  return { metricas, niveles };
}

export function crearConsultas({ almacen, reloj, alertas, costos, servidor, ahora: ocupados = () => ({}) }: DepsConsultas) {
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
        ritmo: ritmoEntregas(prs, ahora, 6, almacen.leerCorridas(MAX_CORRIDAS_HISTORIAL)),
        prs,
        issues: [],
        decisiones: [...almacen.leerDecisiones().filter((d) => d.estado === 'pendiente'), ...almacen.leerHistorial(MAX_HISTORIAL)],
        actividad: almacen.leerActividad(MAX_ACTIVIDAD),
        conversaciones: almacen.leerConversacionesAbiertas().map(({ id, coordinadorId, mensajes, resumida }) => ({ id, coordinadorId, mensajes, resumida })),
        junta: almacen.leerJuntaActiva(),
        corridas: almacen.leerCorridas(MAX_CORRIDAS_CERRADAS),
        hallazgos: almacen.leerHallazgos(),
        peticiones: almacen.leerPeticiones(MAX_PETICIONES),
        repos: [...(almacen.leerAjuste<string[]>(AJUSTE_SEGUIDOS) ?? []), ...Object.keys(almacen.leerAjuste<Record<string, string>>(AJUSTE_LOCALES) ?? {})],
        ahora: ocupados(),
      };
    },
  };
}
