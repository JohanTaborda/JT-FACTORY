import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearCopiasGit } from './git';

// Un "GitHub" local: un repositorio desnudo en <origen>/JohanTaborda/tienda.git con main y develop.
let raiz: string;
let origen: string;
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), 'copias-'));
  origen = join(raiz, 'origen');
  const desnudo = join(origen, 'JohanTaborda', 'tienda.git');
  mkdirSync(desnudo, { recursive: true });
  git(desnudo, 'init', '--bare', '-b', 'main');
  const trabajo = join(raiz, 'trabajo');
  mkdirSync(trabajo);
  git(trabajo, 'init', '-b', 'main');
  git(trabajo, 'config', 'user.email', 'prueba@ejemplo.com');
  git(trabajo, 'config', 'user.name', 'Prueba');
  writeFileSync(join(trabajo, 'README.md'), '# Tienda\n');
  git(trabajo, 'add', '.');
  git(trabajo, 'commit', '-m', 'inicio');
  git(trabajo, 'remote', 'add', 'origin', desnudo);
  git(trabajo, 'push', 'origin', 'main');
  git(trabajo, 'switch', '-c', 'develop');
  // Como en Gitflow, el código está en develop y main solo tiene el README.
  writeFileSync(join(trabajo, 'carrito.ts'), 'export const envio = 12000;' + String.fromCharCode(10));
  git(trabajo, 'add', '.');
  git(trabajo, 'commit', '-m', 'carrito');
  git(trabajo, 'push', 'origin', 'develop');
});

afterAll(() => rmSync(raiz, { recursive: true, force: true }));

describe('copias de trabajo con git', () => {
  it('la carpeta va en CORRIDAS_DIR\\<repositorio>\\corrida-<n>-<resumen>', () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok' });
    expect(copias.carpetaDe('JohanTaborda/tienda', 'c-12', 'El botón de pagar')).toBe(join(raiz, 'corridas', 'tienda', 'corrida-12-el-boton-de-pagar'));
  });

  it('clona el repositorio sin dejar el token en la copia, y al retomarse reutiliza la carpeta', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'secreto-que-no-debe-quedar', origen });
    const carpeta = copias.carpetaDe('JohanTaborda/tienda', 'c-1', 'prueba');
    expect(await copias.preparar('JohanTaborda/tienda', carpeta)).toBe(carpeta);
    // Git en Windows puede convertir los saltos de línea (CRLF): se compara el texto.
    expect(readFileSync(join(carpeta, 'README.md'), 'utf8').trim()).toBe('# Tienda');
    expect(readFileSync(join(carpeta, '.git', 'config'), 'utf8')).not.toContain('secreto-que-no-debe-quedar');
    expect(git(carpeta, 'config', 'core.longpaths')).toBe('true');
    expect(git(carpeta, 'branch', '-r')).toContain('origin/develop');
    // La copia queda en develop (Gitflow): Juan y las áreas leen el código, no el main vacío.
    expect(git(carpeta, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('develop');
    expect(existsSync(join(carpeta, 'carrito.ts'))).toBe(true);

    writeFileSync(join(carpeta, 'nota.txt'), 'trabajo a medias');
    await copias.preparar('JohanTaborda/tienda', carpeta);
    expect(existsSync(join(carpeta, 'nota.txt'))).toBe(true);
  });

  it('si el repositorio no existe, falla con un mensaje claro y sin el token', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'secreto-que-no-debe-quedar', origen });
    const carpeta = copias.carpetaDe('JohanTaborda/no-existe', 'c-2', 'x');
    await expect(copias.preparar('JohanTaborda/no-existe', carpeta)).rejects.toThrow(/No se pudo clonar JohanTaborda\/no-existe/);
    await expect(copias.preparar('JohanTaborda/no-existe', carpeta)).rejects.not.toThrow(/secreto/);
  });
});

describe('el trabajo de la corrida con git', () => {
  it('rama desde develop, commits por paso, cambios, diff, push de la rama y la carpeta proyecto', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', tokenEscritura: 'escritura', origen });
    const repo = 'JohanTaborda/tienda';
    const carpeta = await copias.preparar(repo, copias.carpetaDe(repo, 'c-3', 'trabajo'));
    await copias.rama(carpeta, 'feature/corrida-3-trabajo');
    expect(git(carpeta, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feature/corrida-3-trabajo');
    const base = await copias.cabeza(carpeta);

    expect(await copias.guardar(carpeta, 'test: nada')).toBeNull();
    mkdirSync(join(carpeta, 'src'));
    writeFileSync(join(carpeta, 'src', 'total.test.ts'), 'prueba\n');
    expect(await copias.cambiados(carpeta, base)).toEqual(['src/total.test.ts']);
    const commit = await copias.guardar(carpeta, 'test: agregar la prueba del total');
    expect(commit).toMatch(/^[0-9a-f]{7,}$/);
    expect(git(carpeta, 'log', '-1', '--format=%an <%ae> %s')).toBe('JT Factory <fabrica@jt-factory.local> test: agregar la prueba del total');

    writeFileSync(join(carpeta, 'src', 'total.ts'), 'codigo\n');
    expect(await copias.cambiados(carpeta, commit!)).toEqual(['src/total.ts']);
    await copias.guardar(carpeta, 'feat: calcular el total');
    expect(await copias.diff(carpeta)).toMatch(/src\/total\.ts[\s\S]*\+codigo/);

    await copias.subir(carpeta, 'feature/corrida-3-trabajo');
    expect(git(join(origen, 'JohanTaborda', 'tienda.git'), 'branch', '--list', 'feature/corrida-3-trabajo')).toContain('feature/corrida-3-trabajo');
    await expect(copias.subir(carpeta, 'develop')).rejects.toThrow(/nunca suben a develop/);

    expect(await copias.infoProyecto(repo)).toBeNull();
    expect(await copias.actualizarProyecto(repo)).toBe('clonado');
    const proyecto = join(raiz, 'corridas', 'tienda', 'proyecto');
    expect(await copias.infoProyecto(repo)).toEqual({ carpeta: proyecto, commit: { sha: expect.stringMatching(/^[0-9a-f]{7,}$/), mensaje: 'carrito', fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) } });
    expect(git(proyecto, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('develop');
    expect(await copias.actualizarProyecto(repo)).toBe('actualizado');
    writeFileSync(join(proyecto, 'mio.txt'), 'de Johan');
    expect(await copias.actualizarProyecto(repo)).toBe('sucio');

    writeFileSync(join(carpeta, 'package.json'), '{"scripts":{"test":"vitest run"}}');
    writeFileSync(join(carpeta, 'package-lock.json'), '{}');
    expect(await copias.archivosProyecto(carpeta)).toEqual({ fabrica: undefined, packageJson: '{"scripts":{"test":"vitest run"}}', bloqueos: ['package-lock.json'] });

    await copias.borrar(carpeta);
    expect(existsSync(carpeta)).toBe(false);
  });

  it('sin GITHUB_TOKEN_AGENTES no se sube nada', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen });
    await expect(copias.subir(raiz, 'feature/x')).rejects.toThrow(/GITHUB_TOKEN_AGENTES/);
  });
});
