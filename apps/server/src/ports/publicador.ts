// Puerto de tiempo real: enviar los cambios a los navegadores conectados.
import type { MensajeMundo } from '@jt/shared';

export interface Publicador {
  publicar(mensaje: MensajeMundo): void;
}
