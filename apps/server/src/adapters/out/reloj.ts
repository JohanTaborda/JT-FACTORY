// Adaptador de salida: el reloj real del servidor, en hora de Bogotá.
import { fechaBogota } from '@jt/shared';
import type { Reloj } from '../../ports/reloj';

export const relojReal: Reloj = {
  ahora: () => fechaBogota(),
  ms: () => Date.now(),
};
