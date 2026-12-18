import { describe, expect, it } from 'vitest';
import { cuerpoImportacion, LIMITES_ZIP, planImportacion, repoVacio, tituloImportacion } from './zip';

const MB = 1024 * 1024;
const e = (nombre: string, tamano = 10) => ({ nombre, tamano });

describe('importar un ZIP', () => {
  it('quita la carpeta raíz común y excluye dependencias, compilados, Git, secretos y archivos enormes', () => {
    const plan = planImportacion([
      e('mi-app/'), e('mi-app/package.json'), e('mi-app/src/index.ts'), e('mi-app/.env.example'),
      e('mi-app/node_modules/react/index.js'), e('mi-app/.git/config'), e('mi-app/dist/app.js'), e('mi-app/build/x.js'),
      e('mi-app/.env'), e('mi-app/.env.local'), e('mi-app/video.mp4', LIMITES_ZIP.maxArchivo + 1),
    ], []);
    expect(plan).toEqual({
      incluir: [
        { nombre: 'mi-app/package.json', destino: 'package.json' },
        { nombre: 'mi-app/src/index.ts', destino: 'src/index.ts' },
        { nombre: 'mi-app/.env.example', destino: '.env.example' },
      ],
      excluidos: [
        { ruta: 'node_modules/react/index.js', motivo: 'dependencias (node_modules)' },
        { ruta: '.git/config', motivo: 'historial de Git (.git)' },
        { ruta: 'dist/app.js', motivo: 'compilado (dist)' },
        { ruta: 'build/x.js', motivo: 'compilado (build)' },
        { ruta: '.env', motivo: 'archivo de entorno con secretos' },
        { ruta: '.env.local', motivo: 'archivo de entorno con secretos' },
        { ruta: 'video.mp4', motivo: 'pesa más de 50 MB' },
      ],
    });
  });

  it('sin carpeta raíz común conserva las rutas, y las barras invertidas cuentan como carpetas', () => {
    const plan = planImportacion([e('README.md'), e('src\\app.ts')], []);
    expect(plan).toEqual({ incluir: [{ nombre: 'README.md', destino: 'README.md' }, { nombre: 'src\\app.ts', destino: 'src/app.ts' }], excluidos: [] });
  });

  it('rechaza el ZIP con rutas que salen de la carpeta, enlaces simbólicos o sin archivos', () => {
    expect(planImportacion([e('a/../../fuera.txt')], [])).toEqual({ error: expect.stringMatching(/sale de la carpeta.*fuera\.txt/) });
    expect(planImportacion([e('/etc/passwd')], [])).toEqual({ error: expect.stringMatching(/sale de la carpeta/) });
    expect(planImportacion([e('C:/Windows/x.dll')], [])).toEqual({ error: expect.stringMatching(/sale de la carpeta/) });
    expect(planImportacion([e('app/link')], ['app/link'])).toEqual({ error: expect.stringMatching(/enlaces simbólicos.*app\/link/) });
    expect(planImportacion([e('app/'), e('app/node_modules/x.js')], [])).toEqual({ error: expect.stringMatching(/no tiene archivos para importar/) });
  });

  it('solo importa en un repositorio vacío: README, licencia y archivos de Git no cuentan', () => {
    expect(repoVacio(['README.md', 'LICENSE', '.gitignore', '.gitattributes'])).toBe(true);
    expect(repoVacio(['README.md', 'package.json'])).toBe(false);
  });

  it('el título del PR cabe en 72 caracteres y el cuerpo lista lo excluido', () => {
    expect(tituloImportacion('mi-app.zip')).toBe('chore: importar proyecto desde mi-app.zip');
    expect(tituloImportacion(`${'x'.repeat(90)}.zip`).length).toBeLessThanOrEqual(72);
    const cuerpo = cuerpoImportacion('mi-app.zip', 7, { incluir: [{ nombre: 'a', destino: 'a' }], excluidos: [{ ruta: '.env', motivo: 'archivo de entorno con secretos' }] });
    expect(cuerpo).toMatch(/1 archivo[\s\S]*No se importaron[\s\S]*`\.env`: archivo de entorno con secretos[\s\S]*Corrida 7/);
    expect(LIMITES_ZIP.maxZip).toBe(100 * MB);
  });
});
