// Regla de dependencias de la arquitectura hexagonal ligera (sección "Arquitectura del servidor"):
// domain/ y application/ nunca importan adapters/ ni librerías de red, base de datos o Fastify.
// Se revisa con una lista de lo permitido, así cualquier librería nueva queda fuera por defecto.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TEST = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(TEST, '../src');

/** Carpetas de src/ que cada capa puede importar (además de @jt/shared). */
const PERMITIDO: Record<'domain' | 'application', string[]> = {
  domain: ['domain'],
  application: ['domain', 'ports', 'application'],
};
const PAQUETES = ['@jt/shared'];
const PAQUETES_PRUEBAS = ['vitest'];

const RE_IMPORT = [
  /\b(?:import|export)\s[^'";]*?\bfrom\s*['"]([^'"]+)['"]/g,
  /\bimport\s*['"]([^'"]+)['"]/g,
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
];

/** Imports de un archivo de `capa` que rompen la regla. `archivo` es la ruta absoluta. */
export function importsProhibidos(capa: keyof typeof PERMITIDO, archivo: string, contenido: string): string[] {
  const esPrueba = archivo.endsWith('.test.ts');
  const malos: string[] = [];
  for (const re of RE_IMPORT) {
    for (const [, ruta] of contenido.matchAll(re)) {
      if (ruta.startsWith('.')) {
        const absoluta = resolve(dirname(archivo), ruta);
        // Las pruebas pueden usar los datos de prueba compartidos de test/.
        if (esPrueba && absoluta.startsWith(TEST + sep)) continue;
        const destino = relative(SRC, absoluta).split(sep)[0];
        if (!PERMITIDO[capa].includes(destino)) malos.push(ruta);
      } else if (!PAQUETES.includes(ruta) && !(esPrueba && PAQUETES_PRUEBAS.includes(ruta))) {
        malos.push(ruta);
      }
    }
  }
  return malos;
}

const archivosTs = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? archivosTs(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []);

describe('regla de dependencias', () => {
  it('detecta imports prohibidos (la regla no es vacía)', () => {
    const archivo = join(SRC, 'domain', 'office', 'x.ts');
    const codigo = [
      "import Fastify from 'fastify';",
      "import { drizzle } from 'drizzle-orm/better-sqlite3';",
      "import { Octokit } from '@octokit/rest';",
      "import { leer } from '../../adapters/out/sqlite/almacen';",
      "import type { Reloj } from '../../ports/reloj';",
      "import { readFileSync } from 'node:fs';",
      "import { test } from 'vitest';",
      "const x = await import('ws');",
      "import type { Decision } from '@jt/shared';",
      "import { calcular } from './metrics';",
    ].join('\n');
    expect(importsProhibidos('domain', archivo, codigo)).toEqual([
      'fastify', 'drizzle-orm/better-sqlite3', '@octokit/rest', '../../adapters/out/sqlite/almacen', '../../ports/reloj', 'node:fs', 'vitest', 'ws',
    ]);
    expect(importsProhibidos('application', join(SRC, 'application', 'y.ts'), "import type { Reloj } from '../ports/reloj';")).toEqual([]);
  });

  for (const capa of ['domain', 'application'] as const) {
    it(`${capa}/ solo importa lo permitido`, () => {
      const archivos = archivosTs(join(SRC, capa));
      expect(archivos.length).toBeGreaterThan(0);
      const malos = archivos.flatMap((a) =>
        importsProhibidos(capa, a, readFileSync(a, 'utf8')).map((ruta) => `${relative(SRC, a)} → ${ruta}`));
      expect(malos).toEqual([]);
    });
  }
});
