// Adaptador de los adjuntos de las peticiones: cada uno en data/corridas/adjuntos/<id>/ (fuera de
// Git), con el archivo y sus datos (nombre, tipo y tamaño). Para la corrida se copian a
// .fabrica/adjuntos dentro de la copia del repositorio, que se excluye de los commits.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { ArchivoAdjunto } from '@jt/shared';
import type { PuertoAdjuntos } from '../../../ports/adjuntos';
import { excluirFabrica } from './disco';

const ID = /^a-[a-f0-9]{16}$/;
export const ADJUNTOS_EN_COPIA = '.fabrica/adjuntos';

export function crearAdjuntos(base: string): PuertoAdjuntos {
  const carpeta = (id: string) => {
    if (!ID.test(id)) throw new Error('Adjunto no válido.');
    return join(base, id);
  };

  return {
    async guardar(adjunto, datos) {
      const id = `a-${randomBytes(8).toString('hex')}`;
      await mkdir(carpeta(id), { recursive: true });
      await writeFile(join(carpeta(id), 'archivo'), datos);
      await writeFile(join(carpeta(id), 'datos.json'), JSON.stringify({ nombre: adjunto.nombre, tipo: adjunto.tipo, tamano: adjunto.tamano }));
      return id;
    },

    async leer(id) {
      if (!ID.test(id) || !existsSync(join(carpeta(id), 'archivo'))) return null;
      const d = JSON.parse(await readFile(join(carpeta(id), 'datos.json'), 'utf8')) as Omit<ArchivoAdjunto, 'id'>;
      return { id, nombre: d.nombre, tipo: d.tipo, tamano: d.tamano };
    },

    async datos(id) {
      if (!ID.test(id) || !existsSync(join(carpeta(id), 'archivo'))) return null;
      return new Uint8Array(await readFile(join(carpeta(id), 'archivo')));
    },

    async copiarALaCopia(adjuntos, carpetaCopia) {
      const destino = join(carpetaCopia, ADJUNTOS_EN_COPIA);
      await mkdir(destino, { recursive: true });
      for (const a of adjuntos) {
        if (!a.id) continue;
        // El nombre ya viene limpio (nombreSeguro); basename por si acaso.
        await copyFile(join(carpeta(a.id), 'archivo'), join(destino, basename(a.nombre)));
      }
      await excluirFabrica(carpetaCopia);
      return ADJUNTOS_EN_COPIA;
    },

    async borrar(ids) {
      for (const id of ids) await rm(carpeta(id), { recursive: true, force: true });
    },

    async borrarHuerfanos(conservar, edadMs) {
      if (!existsSync(base)) return;
      const limite = Date.now() - edadMs;
      for (const id of await readdir(base)) {
        if (!ID.test(id) || conservar.includes(id)) continue;
        if ((await stat(join(base, id))).mtimeMs < limite) await rm(join(base, id), { recursive: true, force: true });
      }
    },
  };
}
