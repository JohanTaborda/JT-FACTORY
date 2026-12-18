// Adaptador de salida: lee un ZIP con fflate (JavaScript puro) y escribe en la copia de la corrida
// lo que dice el plan de importación. Cada destino se revisa otra vez: nunca se escribe fuera de la
// carpeta, aunque el plan viniera mal.
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { unzipSync } from 'fflate';
import { enlacesDelZip } from '../../../domain/carriles/zip';
import type { PuertoImportador } from '../../../ports/importador';

export function crearImportadorZip(): PuertoImportador {
  return {
    leer(datos) {
      const entradas: { nombre: string; tamano: number }[] = [];
      try {
        // El filtro solo anota cada entrada; al devolver false no se descomprime nada.
        unzipSync(datos, { filter: (f) => { entradas.push({ nombre: f.name, tamano: f.originalSize }); return false; } });
      } catch {
        throw new Error('El archivo no es un ZIP válido o está dañado.');
      }
      return { entradas, enlaces: enlacesDelZip(datos) };
    },

    async extraer(datos, plan, carpeta) {
      const destinos = new Map(plan.incluir.map((x) => [x.nombre, x.destino]));
      const archivos = unzipSync(datos, { filter: (f) => destinos.has(f.name) });
      const base = resolve(carpeta);
      for (const [nombre, contenido] of Object.entries(archivos)) {
        const destino = resolve(base, destinos.get(nombre)!);
        if (!destino.startsWith(base + sep)) throw new Error(`Ruta fuera de la carpeta: ${nombre}`);
        await mkdir(dirname(destino), { recursive: true });
        await writeFile(destino, contenido);
      }
    },

    async raiz(carpeta) {
      return (await readdir(carpeta)).filter((n) => n !== '.git' && n !== '.fabrica');
    },
  };
}
