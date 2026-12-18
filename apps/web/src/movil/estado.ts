// Navegación del celular: la pestaña de abajo y una pila de pantallas abiertas encima (pedir,
// conversar, un chat, proyectos…). Cada pantalla deja una entrada en el historial, así el botón atrás
// del navegador (o ← Volver) cierra solo la de arriba: del chat se vuelve a la lista de Conversar.
import { create } from 'zustand';

export type PestanaMovil = 'decisiones' | 'corridas' | 'actividad' | 'numeros' | 'mas';
export type PantallaMovil = 'pedir' | 'conversar' | 'proyectos' | 'camara' | { chat: string };

interface MovilState {
  pestana: PestanaMovil;
  pila: PantallaMovil[];
  irA: (p: PestanaMovil) => void;
  abrir: (p: PantallaMovil) => void;
  volver: () => void;
}

export const useMovil = create<MovilState>((set, get) => ({
  pestana: 'decisiones',
  pila: [],
  irA: (pestana) => set({ pestana, pila: [] }),
  abrir: (pantalla) => {
    if (typeof history !== 'undefined') history.pushState({ movil: true }, '');
    set((s) => ({ pila: [...s.pila, pantalla] }));
  },
  volver: () => {
    if (!get().pila.length) return;
    if (typeof history !== 'undefined' && history.state?.movil) history.back();
    else set((s) => ({ pila: s.pila.slice(0, -1) }));
  },
}));

/** La pantalla abierta arriba de todo, o null si se ve la pestaña. */
export const usePantalla = () => useMovil((s) => s.pila.at(-1) ?? null);

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => useMovil.setState((s) => ({ pila: s.pila.slice(0, -1) })));
}
