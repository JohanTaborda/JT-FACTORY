// Navegación del celular: la pestaña de abajo y la pantalla abierta encima (pedir, conversar…).
// Abrir una pantalla deja una entrada en el historial, así el botón atrás del navegador la cierra.
import { create } from 'zustand';

export type PestanaMovil = 'decisiones' | 'corridas' | 'actividad' | 'mas';
export type PantallaMovil = 'pedir' | 'conversar' | 'proyectos' | 'camara' | { chat: string };

interface MovilState {
  pestana: PestanaMovil;
  pantalla: PantallaMovil | null;
  irA: (p: PestanaMovil) => void;
  abrir: (p: PantallaMovil) => void;
  volver: () => void;
}

export const useMovil = create<MovilState>((set, get) => ({
  pestana: 'decisiones',
  pantalla: null,
  irA: (pestana) => set({ pestana, pantalla: null }),
  abrir: (pantalla) => {
    if (typeof history !== 'undefined') history.pushState({ movil: true }, '');
    set({ pantalla });
  },
  volver: () => {
    if (!get().pantalla) return;
    if (typeof history !== 'undefined' && history.state?.movil) history.back();
    else set({ pantalla: null });
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => useMovil.setState({ pantalla: null }));
}
