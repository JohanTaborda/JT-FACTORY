// Zoom de la vista general: toda la terraza en pantalla. Con la cámara a 45°, la planta proyectada
// mide (ancho + fondo) / √2 de ancho y (ancho + fondo) / √6 de alto, más un margen.
import { PLANTA } from '@/plano';

const ANCHO = (PLANTA.ancho + PLANTA.fondo) / Math.SQRT2 + 3;
const ALTO = (PLANTA.ancho + PLANTA.fondo) / Math.sqrt(6) + 4;

/**
 * En el PC, en el espacio libre entre las columnas de paneles (unos 680 px) y bajo la barra
 * superior. En la cámara del celular no hay paneles: la terraza ocupa la pantalla entera.
 */
export function zoomGeneral(ancho: number, alto: number, camara: boolean): number {
  if (camara) return Math.min((ancho - 8) / ANCHO, (alto - 8) / ALTO);
  return Math.max(6, Math.min((ancho - 680) / ANCHO, (alto - 110) / ALTO));
}
