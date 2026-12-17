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
