import { mkdtempSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crearArchivosCorrida } from './disco';

describe('archivos del diseño de una corrida', () => {
  const base = mkdtempSync(join(tmpdir(), 'jtf-archivos-'));
  const archivos = crearArchivosCorrida(base);

  it('guarda y lee las imágenes en data/corridas/<corrida>/diseno', async () => {
    await archivos.guardar('c-7', 'pantalla-1.png', new TextEncoder().encode('png'));
    expect(existsSync(join(base, 'c-7', 'diseno', 'pantalla-1.png'))).toBe(true);
    expect(new TextDecoder().decode((await archivos.leer('c-7', 'pantalla-1.png'))!)).toBe('png');
    expect(await archivos.leer('c-7', 'pantalla-9.png')).toBeNull();
  });

  it('no deja salir de la carpeta de la corrida', async () => {
    await expect(archivos.leer('c-7', '../../secreto')).rejects.toThrow();
    await expect(archivos.guardar('../c-7', 'a.png', new Uint8Array())).rejects.toThrow();
  });

  it('copia las imágenes a .fabrica/diseno de la copia y las excluye de los commits', async () => {
    const copia = mkdtempSync(join(tmpdir(), 'jtf-copia-'));
    mkdirSync(join(copia, '.git', 'info'), { recursive: true });
    expect(await archivos.copiarALaCopia('c-7', copia)).toBe('.fabrica/diseno');
    expect(existsSync(join(copia, '.fabrica', 'diseno', 'pantalla-1.png'))).toBe(true);
    await archivos.copiarALaCopia('c-7', copia);
    expect(readFileSync(join(copia, '.git', 'info', 'exclude'), 'utf8').match(/\.fabrica\//g)).toHaveLength(1);
  });

  it('escribe el diseño dentro de la copia (docs/diseno/), sin salir de ella ni tocar .git', async () => {
    const copia = mkdtempSync(join(tmpdir(), 'jtf-copia-'));
    await archivos.escribirEnLaCopia(copia, 'docs/diseno/corrida-7-buscador/diseno.md', new TextEncoder().encode('# Diseño'));
    expect(readFileSync(join(copia, 'docs', 'diseno', 'corrida-7-buscador', 'diseno.md'), 'utf8')).toBe('# Diseño');
    for (const mala of ['../fuera.md', 'docs/../../fuera.md', join(tmpdir(), 'absoluta.md'), '.git/config', '']) {
      await expect(archivos.escribirEnLaCopia(copia, mala, new Uint8Array()), mala).rejects.toThrow('Ruta no válida');
    }
  });
});
