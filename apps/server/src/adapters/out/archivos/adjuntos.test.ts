import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crearAdjuntos } from './adjuntos';

const datos = new TextEncoder().encode('hola');

describe('adjuntos en el disco de la fábrica', () => {
  it('guarda cada adjunto en su carpeta y lo lee por su id', async () => {
    const base = mkdtempSync(join(tmpdir(), 'jtf-adjuntos-'));
    const adjuntos = crearAdjuntos(base);
    const id = await adjuntos.guardar({ nombre: 'notas.md', tipo: 'text/markdown', tamano: 4 }, datos);
    expect(id).toMatch(/^a-[a-f0-9]{16}$/);
    expect(existsSync(join(base, id, 'archivo'))).toBe(true);
    expect(await adjuntos.leer(id)).toEqual({ id, nombre: 'notas.md', tipo: 'text/markdown', tamano: 4 });
    expect(await adjuntos.leer('a-0000000000000000')).toBeNull();
  });

  it('no acepta ids que salen de su carpeta', async () => {
    const adjuntos = crearAdjuntos(mkdtempSync(join(tmpdir(), 'jtf-adjuntos-')));
    expect(await adjuntos.leer('../secreto')).toBeNull();
    await expect(adjuntos.borrar(['../secreto'])).rejects.toThrow();
  });

  it('los copia a .fabrica/adjuntos de la copia, con su nombre, y los excluye de los commits', async () => {
    const adjuntos = crearAdjuntos(mkdtempSync(join(tmpdir(), 'jtf-adjuntos-')));
    const id = await adjuntos.guardar({ nombre: 'notas.md', tipo: 'text/markdown', tamano: 4 }, datos);
    const copia = mkdtempSync(join(tmpdir(), 'jtf-copia-'));
    mkdirSync(join(copia, '.git', 'info'), { recursive: true });
    expect(await adjuntos.copiarALaCopia([{ id, nombre: 'notas-2.md', tipo: 'text/markdown', tamano: 4 }], copia)).toBe('.fabrica/adjuntos');
    expect(readFileSync(join(copia, '.fabrica', 'adjuntos', 'notas-2.md'), 'utf8')).toBe('hola');
    expect(readFileSync(join(copia, '.git', 'info', 'exclude'), 'utf8')).toContain('.fabrica/');
  });

  it('borra los adjuntos de una corrida y los huérfanos viejos, nunca los que se conservan ni los recientes', async () => {
    const base = mkdtempSync(join(tmpdir(), 'jtf-adjuntos-'));
    const adjuntos = crearAdjuntos(base);
    const guardar = () => adjuntos.guardar({ nombre: 'a.md', tipo: 'text/markdown', tamano: 4 }, datos);
    const [usado, viejo, reciente, conservado] = [await guardar(), await guardar(), await guardar(), await guardar()];
    await adjuntos.borrar([usado]);
    expect(existsSync(join(base, usado))).toBe(false);
    const hace2Dias = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    for (const id of [viejo, conservado]) utimesSync(join(base, id), hace2Dias, hace2Dias);
    await adjuntos.borrarHuerfanos([conservado], 24 * 60 * 60 * 1000);
    expect([viejo, reciente, conservado].map((id) => existsSync(join(base, id)))).toEqual([false, true, true]);
  });
});
