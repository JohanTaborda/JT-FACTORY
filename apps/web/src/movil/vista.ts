// Qué interfaz ve Johan: la del celular si el lado corto de la pantalla mide menos de 600 px (un
// iPhone, en vertical u horizontal); la del PC en un iPad o un computador. "Ver versión de PC"
// fuerza la del PC y se recuerda en este navegador.
import { create } from 'zustand';

export type PreferenciaVista = 'auto' | 'pc';

const LADO_CORTO_CELULAR = 600;
const CLAVE = 'jt-vista';

export function esCelular(ancho: number, alto: number, preferencia: PreferenciaVista): boolean {
  return preferencia !== 'pc' && Math.min(ancho, alto) < LADO_CORTO_CELULAR;
}

function leerPreferencia(): PreferenciaVista {
  try {
    return localStorage.getItem(CLAVE) === 'pc' ? 'pc' : 'auto';
  } catch {
    return 'auto';
  }
}

const calcular = (preferencia: PreferenciaVista) =>
  typeof window !== 'undefined' && esCelular(window.innerWidth, window.innerHeight, preferencia);

const useVista = create<{ preferencia: PreferenciaVista; celular: boolean }>(() => {
  const preferencia = typeof window !== 'undefined' ? leerPreferencia() : 'auto';
  return { preferencia, celular: calcular(preferencia) };
});

if (typeof window !== 'undefined') {
  const recalcular = () => useVista.setState((s) => ({ celular: calcular(s.preferencia) }));
  window.addEventListener('resize', recalcular);
  window.addEventListener('orientationchange', recalcular);
}

// La clase html.es-movil deja los diálogos a pantalla completa y los campos a 16 px (ver index.css):
// los diálogos van en un portal fuera de la interfaz, así que la marca va en <html>.
if (typeof document !== 'undefined') {
  const marcar = (celular: boolean) => document.documentElement.classList.toggle('es-movil', celular);
  marcar(useVista.getState().celular);
  useVista.subscribe((s) => marcar(s.celular));
}

/** true si se debe mostrar la interfaz del celular. */
export const useEsCelular = () => useVista((s) => s.celular);

/** true si Johan eligió "Ver versión de PC" en un celular. */
export const usePrefierePc = () => useVista((s) => s.preferencia === 'pc');

/** Fuerza (o quita) la interfaz del PC en este navegador. */
export function preferirVistaPc(si: boolean) {
  const preferencia: PreferenciaVista = si ? 'pc' : 'auto';
  try {
    if (si) localStorage.setItem(CLAVE, 'pc');
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento (modo privado estricto): vale solo para esta visita.
  }
  useVista.setState({ preferencia, celular: calcular(preferencia) });
}
