// Ponerse al día al volver a la pestaña. Con la pestaña oculta, el navegador deja de dibujar la
// escena y las caminatas se congelan, aunque el servidor siga trabajando. Al volver tras un rato,
// durante una ventana corta quien tenía una caminata pendiente aparece directamente en su destino
// (y las que se encadenan, como volver de una entrega, también), para que la escena muestre el
// estado de ahora y no lo que pasaba al salir.

/** Una salida más corta que esto no cuenta: cambiar de pestaña un momento no hace saltar a nadie. */
export const MIN_OCULTA_MS = 2_000;
/** Cuánto dura el salto tras volver; alcanza para las caminatas encadenadas (entrega y regreso). */
export const VENTANA_MS = 1_500;

export function crearAlDia() {
  let ocultaDesde: number | null = null;
  let saltarHasta = 0;
  return {
    ocultar(ahora: number) {
      ocultaDesde = ahora;
    },
    mostrar(ahora: number) {
      if (ocultaDesde !== null && ahora - ocultaDesde >= MIN_OCULTA_MS) saltarHasta = ahora + VENTANA_MS;
      ocultaDesde = null;
    },
    /** Si las caminatas de este momento van directo a su destino. */
    saltar(ahora: number) {
      return ahora < saltarHasta;
    },
  };
}

const alDia = crearAlDia();

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') alDia.ocultar(performance.now());
    else alDia.mostrar(performance.now());
  });
}

/** Si ahora mismo hay que ponerse al día (se consulta en cada frame). */
export const ponerseAlDia = () => alDia.saltar(performance.now());
