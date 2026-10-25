// Datos de prueba compartidos: un PR remoto base, los umbrales de alerta y un reloj fijo.
import type { Alertas, Decision, PullRequest } from '@jt/shared';
import type { PrRemoto } from '../src/domain/office/engine';

/** Lunes 19 de octubre de 2026; "ahora" es el martes 20 a las 10:00 (Bogotá). */
export const AHORA = '2026-10-20T10:00';

export const ALERTAS: Alertas = {
  colaMaxHoras: 24, prMaxDias: 2, decisionMaxHoras: 24, usoPlanAviso: 80, usoPlanPausa: 100, usoPlanTopeSemanal: 2_000_000,
  reintentosMax: 3, sentryUmbralUsuarios: 10, tokenAvisoDias: 30, respaldoNochesFallidas: 2,
};

export const prRemoto = (cambios: Partial<PrRemoto> = {}): PrRemoto => ({
  repo: 'johan/prueba',
  numero: 7,
  titulo: 'Agregar botón de exportar',
  url: 'https://github.com/johan/prueba/pull/7',
  rama: 'feature/exportar',
  sha: 'aaa111',
  borrador: false,
  estado: 'abierto',
  ci: 'sin_ci',
  abierto: '2026-10-20T09:00',
  ...cambios,
});

export const prGuardado = (cambios: Partial<PullRequest> = {}): PullRequest => ({
  numero: 7,
  titulo: 'Agregar botón de exportar',
  repo: 'johan/prueba',
  url: 'https://github.com/johan/prueba/pull/7',
  rama: 'feature/exportar',
  estado: 'abierto',
  ci: 'sin_ci',
  abierto: '2026-10-20T09:00',
  borrador: false,
  sha: 'aaa111',
  ...cambios,
});

export const decision = (cambios: Partial<Decision> = {}): Decision => ({
  id: 'd-1',
  tipo: 'revisar_pr',
  titulo: 'PR #7: Agregar botón de exportar',
  contexto: 'johan/prueba · feature/exportar',
  areaOrigenId: 'devsecops',
  prUrl: 'https://github.com/johan/prueba/pull/7',
  opciones: [
    { id: 'fusionar', texto: 'Fusionar', accion: 'aprobar_paso' },
    { id: 'archivar', texto: 'Archivar', accion: 'archivar' },
  ],
  prioridad: 'media',
  estado: 'pendiente',
  creada: '2026-10-20T09:00',
  ...cambios,
});

/** Generador de ids predecible: d-1, d-2… */
export function ids(prefijo = 'd') {
  let n = 0;
  return () => `${prefijo}-${++n}`;
}
