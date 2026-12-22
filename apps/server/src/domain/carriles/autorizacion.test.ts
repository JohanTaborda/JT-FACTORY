import { describe, expect, it } from 'vitest';
import { esArchivoDePreparacion, patronesAutorizables, permitidoPorExcepcion, patronesActivos } from './autorizacion';

describe('archivos de preparación de un proyecto sin pruebas', () => {
  it('acepta lo mínimo para correr pruebas en la raíz', () => {
    for (const r of ['package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'fabrica.json', '.gitignore', 'tsconfig.json', 'tsconfig.node.json', 'vitest.config.ts', 'vite.config.mjs'])
      expect(esArchivoDePreparacion(r), r).toBe(true);
  });
  it('rechaza el código de la app y los archivos fuera de la raíz', () => {
    for (const r of ['src/main.ts', 'index.html', 'app/package.json', 'src/vite.config.ts', '.env', 'README.md'])
      expect(esArchivoDePreparacion(r), r).toBe(false);
  });
});

describe('excepciones autorizadas por Johan', () => {
  it('un patrón vale por archivo exacto, por carpeta terminada en / o con comodines', () => {
    expect(permitidoPorExcepcion('src/setup.ts', ['src/setup.ts'])).toBe(true);
    expect(permitidoPorExcepcion('docs/specs/a.html', ['docs/specs/'])).toBe(true);
    expect(permitidoPorExcepcion('src/estilos/base.css', ['src/**/*.css'])).toBe(true);
    expect(permitidoPorExcepcion('src/main.ts', ['src/*.css', 'docs/'])).toBe(false);
    expect(permitidoPorExcepcion('src/setup.tsx', ['src/setup.ts'])).toBe(false);
  });

  it('nunca autoriza secretos ni rutas fuera del repositorio', () => {
    expect(patronesAutorizables([' src/setup.ts ', '.env', 'config/.env.local', 'llave.pem', 'id.key', '../fuera.ts', '/etc/passwd', 'C:/x.ts', '', 'src/setup.ts'])).toEqual(['src/setup.ts']);
  });

  it('solo aplican las aprobadas del paso en curso', () => {
    const c = { autorizaciones: [
      { pasoId: 'nf-pruebas', archivos: ['src/setup.ts'], motivo: 'a', aprobada: true },
      { pasoId: 'nf-pruebas', archivos: ['src/otro.ts'], motivo: 'b', aprobada: false },
      { pasoId: 'nf-frontend', archivos: ['x.ts'], motivo: 'c', aprobada: true },
    ] };
    expect(patronesActivos(c, 'nf-pruebas')).toEqual(['src/setup.ts']);
    expect(patronesActivos({}, 'nf-pruebas')).toEqual([]);
  });
});
