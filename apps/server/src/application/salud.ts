// Caso de uso: la salud del servidor (GET /salud). La usan el script de despliegue y el aviso de
// vida a Healthchecks.io. Solo dice la versión y si la base contesta: nada sensible.
import type { Almacen } from '../ports/almacen';

export interface Salud {
  estado: 'ok' | 'error';
  version: string;
  base: 'ok' | 'error';
}

export function crearSalud({ almacen, version }: { almacen: Pick<Almacen, 'comprobar'>; version: string }) {
  return (): Salud => {
    try {
      almacen.comprobar();
      return { estado: 'ok', version, base: 'ok' };
    } catch {
      return { estado: 'error', version, base: 'error' };
    }
  };
}
