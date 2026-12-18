// Modo de la oficina: real (el servidor, por defecto) o Demostración (el guion y los datos de
// ejemplo de la Etapa A, sin servidor). Se recuerda en este navegador; cambiarlo recarga la página.

const CLAVE = 'jt-factory:demostracion';

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE) === '1';
  } catch {
    return false;
  }
}

/** ¿La oficina está en modo Demostración? Se fija al cargar la página. */
export const DEMOSTRACION = leer();

export function cambiarDemostracion(activa: boolean) {
  try {
    if (activa) localStorage.setItem(CLAVE, '1');
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin almacenamiento: el cambio no se puede recordar.
  }
  location.reload();
}

/** Fase en que se conecta cada función que todavía no tiene servidor (solo en modo real). Las acciones
 * de la bandeja tienen su propia tabla, compartida con el servidor: accionPendiente de @jt/shared. */
export const FASE: Record<'chat' | 'opinion' | 'juntaChat' | 'peticiones' | 'adjuntos' | 'zip', number | null> = {
  chat: null, opinion: null, juntaChat: null, peticiones: null, adjuntos: null,
  // El ZIP del proyecto llega al final de la fase 11 (parte 5c): todavía no se sube.
  zip: null,
};

/** Fase en que llega una función, o null si ya funciona (en Demostración, todo funciona con ejemplos). */
export const faseDe = (funcion: keyof typeof FASE): number | null => (DEMOSTRACION ? null : FASE[funcion]);
