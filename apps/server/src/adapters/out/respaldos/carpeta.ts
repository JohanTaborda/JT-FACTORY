// Adaptador de salida: los respaldos en una carpeta del disco (/var/backups/fabrica en el
// servidor). La copia se escribe primero como .parcial y solo al terminar toma su nombre, así un
// respaldo a medias nunca parece completo.
import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { PuertoRespaldos } from '../../../ports/respaldos';

export function crearRespaldosEnCarpeta({ dir, respaldar }: { dir: string; respaldar: (destino: string) => Promise<void> }): PuertoRespaldos {
  const ruta = (nombre: string) => {
    if (basename(nombre) !== nombre) throw new Error(`Nombre de respaldo inválido: ${nombre}`);
    return join(dir, nombre);
  };
  return {
    async crear(nombre) {
      await mkdir(dir, { recursive: true });
      const parcial = ruta(`${nombre}.parcial`);
      try {
        await respaldar(parcial);
        await rename(parcial, ruta(nombre));
      } finally {
        await rm(parcial, { force: true });
      }
    },
    async listar() {
      return readdir(dir).catch((e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? [] : Promise.reject(e)));
    },
    async borrar(nombre) {
      await rm(ruta(nombre));
    },
  };
}
