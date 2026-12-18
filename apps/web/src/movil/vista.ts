// Qué interfaz ve Johan: la del celular si el lado corto de la pantalla mide menos de 600 px (un
// iPhone, en vertical u horizontal); la del PC en un iPad o un computador. No hay forma de forzar
// la del PC en el celular: se ve mal y Johan la descartó.
import { create } from 'zustand';

const LADO_CORTO_CELULAR = 600;

export function esCelular(ancho: number, alto: number): boolean {
  return Math.min(ancho, alto) < LADO_CORTO_CELULAR;
}

/** Quita el "Ver versión de PC" que pudo quedar guardado en la parte b, para que no tenga efecto. */
export function borrarPreferenciaVieja(almacen: Pick<Storage, 'removeItem'>) {
  almacen.removeItem('jt-vista');
}

const calcular = () => typeof window !== 'undefined' && esCelular(window.innerWidth, window.innerHeight);

const useVista = create<{ celular: boolean }>(() => ({ celular: calcular() }));

if (typeof window !== 'undefined') {
  try {
    borrarPreferenciaVieja(localStorage);
  } catch {
    // Sin almacenamiento (modo privado estricto): no hay nada que borrar.
  }
  const recalcular = () => useVista.setState({ celular: calcular() });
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
