// Adaptador de los archivos de una corrida en la fábrica: las imágenes del diseño de Carolina en
// data/corridas/<corrida>/diseno/ (fuera de Git). Para Desarrollo se copian a .fabrica/diseno dentro
// de la copia del repositorio, que se excluye de los commits con .git/info/exclude.
import { appendFile, copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { PuertoArchivosCorrida } from '../../../ports/archivos-corrida';

const SEGURO = /^[a-z0-9][a-z0-9._-]*$/i;
export const CARPETA_EN_COPIA = '.fabrica/diseno';

export function crearArchivosCorrida(base: string): PuertoArchivosCorrida {
  const carpeta = (corridaId: string) => {
    if (!SEGURO.test(corridaId)) throw new Error('Corrida no válida.');
    return join(base, corridaId, 'diseno');
  };
  const ruta = (corridaId: string, archivo: string) => {
    if (!SEGURO.test(archivo) || basename(archivo) !== archivo) throw new Error('Nombre de archivo no válido.');
    return join(carpeta(corridaId), archivo);
  };

  return {
    async guardar(corridaId, archivo, datos) {
      await mkdir(carpeta(corridaId), { recursive: true });
      await writeFile(ruta(corridaId, archivo), datos);
    },

    async leer(corridaId, archivo) {
      const r = ruta(corridaId, archivo);
      return existsSync(r) ? new Uint8Array(await readFile(r)) : null;
    },

    async copiarALaCopia(corridaId, carpetaCopia) {
      const destino = join(carpetaCopia, CARPETA_EN_COPIA);
      await mkdir(destino, { recursive: true });
      const origen = carpeta(corridaId);
      if (existsSync(origen)) for (const f of await readdir(origen)) await copyFile(join(origen, f), join(destino, f));
      await excluirFabrica(carpetaCopia);
      return CARPETA_EN_COPIA;
    },

    async escribirEnLaCopia(carpetaCopia, ruta, datos) {
      // Solo rutas relativas que quedan dentro de la copia (nada de .. ni de .git).
      const destino = resolve(carpetaCopia, ruta);
      const dentro = relative(resolve(carpetaCopia), destino);
      if (!ruta || isAbsolute(ruta) || !dentro || dentro.startsWith('..') || isAbsolute(dentro) || dentro.split(/[\\/]/)[0] === '.git') {
        throw new Error('Ruta no válida en la copia.');
      }
      await mkdir(dirname(destino), { recursive: true });
      await writeFile(destino, datos);
    },
  };
}

/** Excluye .fabrica/ de los commits de la copia (en .git/info/exclude, que no se sube). */
export async function excluirFabrica(carpetaCopia: string) {
  if (!existsSync(join(carpetaCopia, '.git'))) return;
  const excluir = join(carpetaCopia, '.git', 'info', 'exclude');
  await mkdir(join(carpetaCopia, '.git', 'info'), { recursive: true });
  const actual = existsSync(excluir) ? await readFile(excluir, 'utf8') : '';
  if (!actual.split(/\r?\n/).includes('.fabrica/')) await appendFile(excluir, `${actual && !actual.endsWith('\n') ? '\n' : ''}.fabrica/\n`);
}
