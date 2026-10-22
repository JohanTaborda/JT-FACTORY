// Estado de las conexiones del servidor (GitHub y Claude) para la insignia de la barra superior.
// Lo comparten los monitores de cada conexión; cada cambio se publica como servidor.estado.
import type { EstadoServidor } from '@jt/shared';
import type { Publicador } from '../ports/publicador';

export interface EstadoServidorVivo {
  leer(): EstadoServidor;
  /** Cambia una parte del estado; si cambió algo, lo publica completo. */
  actualizar(cambios: Partial<EstadoServidor>): void;
}

export function crearEstadoServidor(publicador: Publicador, inicial: EstadoServidor): EstadoServidorVivo {
  let estado = inicial;
  return {
    leer: () => estado,
    actualizar(cambios) {
      const nuevo = { ...estado, ...cambios };
      for (const k of Object.keys(nuevo) as (keyof EstadoServidor)[]) if (nuevo[k] === undefined) delete nuevo[k];
      if (JSON.stringify(nuevo) === JSON.stringify(estado)) return;
      estado = nuevo;
      publicador.publicar({ tipo: 'servidor.estado', servidor: estado });
    },
  };
}
