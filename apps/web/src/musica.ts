// Música tranquila de la oficina (excepción de Johan a "sin efectos"): piano de dominio público o
// CC0, en orden al azar y sin repetir la que acaba de sonar. Solo suena si Johan la prende: los
// navegadores (y el iPhone) no dejan sonar audio sin un toque, así que si quedó prendida de una
// visita anterior, espera al primer toque en cualquier parte. Créditos: public/musica/CREDITOS.md.
import { create } from 'zustand';

export const PISTAS: { archivo: string; titulo: string }[] = [
  { archivo: '/musica/01-gymnopedie-1.mp3', titulo: 'Satie · Gymnopédie n.º 1' },
  { archivo: '/musica/02-gymnopedie-2.mp3', titulo: 'Satie · Gymnopédie n.º 2' },
  { archivo: '/musica/03-nocturno-op9-2.mp3', titulo: 'Chopin · Nocturno op. 9 n.º 2' },
  { archivo: '/musica/04-nocturno-op72-1.mp3', titulo: 'Chopin · Nocturno op. 72 n.º 1' },
];

/** La siguiente pista, al azar, sin repetir la actual (salvo que haya una sola). */
export function siguientePista(actual: number | null, total: number, azar: () => number): number {
  if (total <= 1) return 0;
  if (actual === null) return Math.min(total - 1, Math.floor(azar() * total));
  // Elige entre las otras total - 1 y salta la actual.
  const i = Math.min(total - 2, Math.floor(azar() * (total - 1)));
  return i >= actual ? i + 1 : i;
}

const CLAVE = 'jt-musica';
const VOLUMEN = 0.25;

interface MusicaState {
  /** Johan la quiere prendida (se recuerda en este navegador). */
  prendida: boolean;
  /** Está sonando ahora. Prendida y sin sonar = espera un toque para arrancar. */
  sonando: boolean;
  pista: number | null;
  alternar: () => void;
}

let audio: HTMLAudioElement | null = null;

function guardar(prendida: boolean) {
  try {
    if (prendida) localStorage.setItem(CLAVE, '1');
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: vale solo para esta visita.
  }
}

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE) === '1';
  } catch {
    return false;
  }
}

export const useMusica = create<MusicaState>((set, get) => {
  const tocar = (pista: number) => {
    if (!audio) {
      audio = new Audio();
      audio.preload = 'none';
      audio.volume = VOLUMEN;
      audio.addEventListener('ended', () => tocar(siguientePista(get().pista, PISTAS.length, Math.random)));
    }
    audio.src = PISTAS[pista].archivo;
    set({ pista });
    audio.play().then(() => set({ sonando: true }), () => set({ sonando: false }));
  };

  return {
    prendida: typeof window !== 'undefined' && leer(),
    sonando: false,
    pista: null,
    alternar: () => {
      const { sonando, pista } = get();
      if (sonando) {
        audio?.pause();
        set({ sonando: false, prendida: false });
        guardar(false);
        return;
      }
      set({ prendida: true });
      guardar(true);
      if (audio && pista !== null && audio.src) {
        audio.play().then(() => set({ sonando: true }), () => set({ sonando: false }));
      } else {
        tocar(siguientePista(null, PISTAS.length, Math.random));
      }
    },
  };
});

// Si quedó prendida de una visita anterior: arranca con el primer toque en cualquier parte.
if (typeof document !== 'undefined' && useMusica.getState().prendida) {
  const arrancar = (e: PointerEvent) => {
    // El botón de música ya lo prende con su propio toque.
    if ((e.target as Element | null)?.closest?.('[data-musica]')) return;
    const { prendida, sonando, alternar } = useMusica.getState();
    if (prendida && !sonando) alternar();
  };
  document.addEventListener('pointerdown', arrancar, { once: true, capture: true });
}
