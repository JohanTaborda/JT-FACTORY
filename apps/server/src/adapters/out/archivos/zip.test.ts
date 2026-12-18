import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { zipSync } from 'fflate';
import { planImportacion } from '../../../domain/carriles/zip';
import { crearImportadorZip } from './zip';

const raiz = mkdtempSync(join(tmpdir(), 'zip-'));
afterAll(() => rmSync(raiz, { recursive: true, force: true }));
const t = (s: string) => new TextEncoder().encode(s);

describe('importador de ZIP', () => {
  it('lista las entradas, escribe solo lo del plan y deja fuera lo excluido', async () => {
    const zip = zipSync({ 'app/package.json': t('{}'), 'app/src/a.ts': t('export {}'), 'app/node_modules/x.js': t('x'), 'app/.env': t('SECRETO=1') });
    const importador = crearImportadorZip();
    const { entradas, enlaces } = importador.leer(zip);
    expect(entradas.map((e) => e.nombre).sort()).toEqual(['app/.env', 'app/node_modules/x.js', 'app/package.json', 'app/src/a.ts']);
    expect(enlaces).toEqual([]);
    const plan = planImportacion(entradas, enlaces);
    if ('error' in plan) throw new Error(plan.error);
    const carpeta = join(raiz, 'copia');
    mkdirSync(join(carpeta, '.git'), { recursive: true });
    await importador.extraer(zip, plan, carpeta);
    expect(readFileSync(join(carpeta, 'src', 'a.ts'), 'utf8')).toBe('export {}');
    expect(existsSync(join(carpeta, '.env'))).toBe(false);
    expect(existsSync(join(carpeta, 'node_modules'))).toBe(false);
    expect((await importador.raiz(carpeta)).sort()).toEqual(['package.json', 'src']);
  });

  it('encuentra los enlaces simbólicos en el directorio central del ZIP', () => {
    const zip = zipSync({
      'app/a.txt': [t('hola'), { os: 3, attrs: (0o100644 << 16) >>> 0 }],
      'app/enlace': [t('/etc/passwd'), { os: 3, attrs: (0o120777 << 16) >>> 0 }],
    });
    expect(crearImportadorZip().leer(zip).enlaces).toEqual(['app/enlace']);
  });

  it('no escribe fuera de la carpeta aunque el plan venga mal, y rechaza lo que no es un ZIP', async () => {
    const zip = zipSync({ 'a.txt': t('a') });
    const importador = crearImportadorZip();
    await expect(importador.extraer(zip, { incluir: [{ nombre: 'a.txt', destino: '../fuera.txt' }], excluidos: [] }, join(raiz, 'otra'))).rejects.toThrow(/fuera de la carpeta/);
    expect(existsSync(join(raiz, 'fuera.txt'))).toBe(false);
    expect(() => importador.leer(t('no soy un zip'))).toThrow(/no es un ZIP válido/);
  });
});
