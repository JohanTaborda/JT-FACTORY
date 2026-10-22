// Lo que necesitan los casos de uso de la oficina: los puertos y la configuración de data/.
import type { Alertas, Costos, EstadoServidor } from '@jt/shared';
import type { Almacen } from '../ports/almacen';
import type { Publicador } from '../ports/publicador';
import type { Reloj } from '../ports/reloj';

export interface DepsOficina {
  almacen: Almacen;
  publicador: Publicador;
  reloj: Reloj;
  alertas: Alertas;
  nuevoId: () => string;
}

export interface DepsConsultas {
  almacen: Almacen;
  reloj: Reloj;
  alertas: Alertas;
  costos: Costos;
  /** Estado de las conexiones del servidor, para la insignia. */
  servidor: () => EstadoServidor;
}
