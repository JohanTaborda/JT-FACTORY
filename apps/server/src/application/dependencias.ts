// Lo que necesitan los casos de uso de la oficina: los puertos y la configuración de data/.
import type { Alertas, AreaId, Costos, EstadoServidor } from '@jt/shared';
import type { Almacen } from '../ports/almacen';
import type { Publicador } from '../ports/publicador';
import type { Reloj } from '../ports/reloj';

export interface DepsOficina {
  almacen: Almacen;
  publicador: Publicador;
  reloj: Reloj;
  alertas: Alertas;
  nuevoId: () => string;
  /** Coordinador de cada área (Juan en Gerencia): recibe la memoria de las decisiones de su área. */
  coordinadorDe?: (areaId: AreaId) => string | null;
}

export interface DepsConsultas {
  almacen: Almacen;
  reloj: Reloj;
  alertas: Alertas;
  costos: Costos;
  /** Estado de las conexiones del servidor, para la insignia. */
  servidor: () => EstadoServidor;
  /** Lo que hace cada persona ahora en su corrida (la burbuja), por id. */
  ahora?: () => Record<string, string>;
}
