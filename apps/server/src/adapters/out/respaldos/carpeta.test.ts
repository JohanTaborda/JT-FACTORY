import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { crearRespaldosEnCarpeta } from './carpeta';

const temporales: string[] = [];
afterEach(() => { temporales.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })); });
const carpeta = () => {
  const d = mkdtempSync(join(tmpdir(), 'jt-respaldos-'));
  temporales.push(d);
  return join(d, 'respaldos');
};

describe('respaldos en una carpeta', () => {
  it('crea la carpeta si falta, escribe la copia con su nombre y lista y borra respaldos', async () => {
    const dir = carpeta();
    const r = crearRespaldosEnCarpeta({ dir, respaldar: async (destino) => writeFileSync(destino, 'copia') });
    await r.crear('fabrica-2026-10-24.db');
    await r.crear('fabrica-2026-10-25.db');
    expect((await r.listar()).sort()).toEqual(['fabrica-2026-10-24.db', 'fabrica-2026-10-25.db']);
    await r.borrar('fabrica-2026-10-24.db');
    expect(await r.listar()).toEqual(['fabrica-2026-10-25.db']);
  });

  it('si la copia falla no deja un archivo a medias que parezca un respaldo', async () => {
    const dir = carpeta();
    const r = crearRespaldosEnCarpeta({
      dir,
      respaldar: async (destino) => { writeFileSync(destino, 'a medias'); throw new Error('disco lleno'); },
    });
    await expect(r.crear('fabrica-2026-10-24.db')).rejects.toThrow('disco lleno');
    expect(readdirSync(dir)).toEqual([]);
    expect(existsSync(join(dir, 'fabrica-2026-10-24.db'))).toBe(false);
  });

  it('no borra nada fuera de la carpeta', async () => {
    const r = crearRespaldosEnCarpeta({ dir: carpeta(), respaldar: async () => {} });
    await expect(r.borrar('../fabrica.db')).rejects.toThrow();
  });
});
