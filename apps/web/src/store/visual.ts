// Estado solo visual: no cambia el estado de la fábrica ("Vida en la oficina").
// Las posiciones por frame viven en un Map de referencias, fuera de React.

import { create } from 'zustand';
import type { Vector3 } from 'three';
import type { AreaId, Punto2 } from '@jt/shared';

/** Milisegundos que una carpeta queda en la bandeja antes de que el área la recoja. */
const DURACION_CARPETA = 25_000;
let carpetas = 0;

/** Posición actual de cada figura, escrita en useFrame por Character. */
export const posiciones = new Map<string, Vector3>();

/** Salida visual de un personaje. `forzada` la hace aunque esté trabajando (Juan llevando un pedido). */
export type Excursion =
  | { tipo: 'cafe'; lugar: Punto2; mira: Punto2; hasta: number; forzada?: boolean }
  | { tipo: 'charla'; conId: string; lugar: Punto2; mira: Punto2; hasta: number; forzada?: boolean };

interface VisualState {
  excursiones: Record<string, Excursion>;
  /** Participantes de la junta que ya llegaron a su asiento. */
  enSala: Record<string, boolean>;
  marcarEnSala: (id: string, sentado: boolean) => void;
  /** Carpetas en la bandeja de cada área: el color es el del área que las entregó. */
  bandejas: Partial<Record<AreaId, { id: number; color: string; hasta: number }[]>>;
  dejarCarpeta: (areaId: AreaId, color: string) => void;
  /** La gente del área recoge las carpetas viejas (solo visual). */
  recogerCarpetas: (ahora: number) => void;
  iniciar: (id: string, e: Excursion) => void;
  terminar: (id: string) => void;
}

export const useVisual = create<VisualState>()((set) => ({
  excursiones: {},
  enSala: {},
  bandejas: {},
  dejarCarpeta: (areaId, color) => set((s) => ({
    bandejas: { ...s.bandejas, [areaId]: [...(s.bandejas[areaId] ?? []), { id: ++carpetas, color, hasta: performance.now() + DURACION_CARPETA }].slice(-3) },
  })),
  recogerCarpetas: (ahora) => set((s) => {
    const quedan = Object.fromEntries(Object.entries(s.bandejas).map(([k, cs]) => [k, (cs ?? []).filter((c) => c.hasta > ahora)]));
    const cambio = Object.entries(s.bandejas).some(([k, cs]) => (cs ?? []).length !== quedan[k].length);
    return cambio ? { bandejas: quedan } : s;
  }),
  marcarEnSala: (id, sentado) => set((s) => (s.enSala[id] === sentado ? s : { enSala: { ...s.enSala, [id]: sentado } })),
  iniciar: (id, e) => set((s) => ({ excursiones: { ...s.excursiones, [id]: e } })),
  terminar: (id) => set((s) => {
    const { [id]: _, ...resto } = s.excursiones;
    return { excursiones: resto };
  }),
}));
