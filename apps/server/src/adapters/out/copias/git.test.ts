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

  it('un commit puede llevar solo algunos archivos: la preparación del proyecto antes de las pruebas', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', tokenEscritura: 'escritura', origen });
    const repo = 'JohanTaborda/tienda';
    const carpeta = await copias.preparar(repo, copias.carpetaDe(repo, 'c-9', 'preparar'));
    await copias.rama(carpeta, 'feature/corrida-9-preparar');
    writeFileSync(join(carpeta, 'package.json'), '{"scripts":{"test":"vitest run"}}\n');
    mkdirSync(join(carpeta, 'tests'));
    writeFileSync(join(carpeta, 'tests', 'landing.test.ts'), 'prueba\n');
    const prep = await copias.guardar(carpeta, 'build: preparar el proyecto para las pruebas', ['package.json']);
    expect(git(carpeta, 'show', '--name-only', '--format=', prep!)).toBe('package.json');
    expect(await copias.guardar(carpeta, 'build: nada más', ['package.json'])).toBeNull();
    const prueba = await copias.guardar(carpeta, 'test: agregar las pruebas de aceptación de la corrida 9');
    expect(git(carpeta, 'show', '--name-only', '--format=', prueba!)).toBe('tests/landing.test.ts');
  });

  it('sin GITHUB_TOKEN_AGENTES no se sube nada', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen });
    await expect(copias.subir(raiz, 'feature/x')).rejects.toThrow(/GITHUB_TOKEN_AGENTES/);
  });
});

describe('carpeta local de Johan', () => {
  /** Un repositorio de Johan en su PC, con develop (y main con el README). */
  function repoDeJohan(nombre: string, conDevelop = true) {
    const ruta = join(raiz, 'pc', nombre);
    mkdirSync(ruta, { recursive: true });
    git(ruta, 'init', '-b', 'main');
    git(ruta, 'config', 'user.email', 'johan@ejemplo.com');
    git(ruta, 'config', 'user.name', 'Johan');
    writeFileSync(join(ruta, 'README.md'), '# Mi app\n');
    git(ruta, 'add', '.');
    git(ruta, 'commit', '-m', 'inicio');
    if (conDevelop) git(ruta, 'branch', 'develop');
    return ruta;
  }

  it('acepta solo la raíz de un repositorio con develop, fuera de CORRIDAS_DIR, y propone un nombre', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen });
    const ruta = repoDeJohan('Mi App Ñandú');
    expect(await copias.validarLocal(ruta)).toBe('mi-app-nandu');
    await expect(copias.validarLocal('relativa/mi-app')).rejects.toThrow(/ruta completa/);
    await expect(copias.validarLocal(join(raiz, 'pc', 'no-existe'))).rejects.toThrow(/no existe/);
    mkdirSync(join(ruta, 'src'));
    await expect(copias.validarLocal(join(ruta, 'src'))).rejects.toThrow(/raíz del repositorio/);
    const sinGit = join(raiz, 'pc', 'sin-git');
    mkdirSync(sinGit, { recursive: true });
    await expect(copias.validarLocal(sinGit)).rejects.toThrow(/no es un repositorio Git/);
    await expect(copias.validarLocal(repoDeJohan('sin-develop', false))).rejects.toThrow(/develop/);
    const adentro = join(raiz, 'corridas', 'tienda', 'proyecto-copia');
    mkdirSync(adentro, { recursive: true });
    git(adentro, 'init', '-b', 'develop');
    await expect(copias.validarLocal(adentro)).rejects.toThrow(/CORRIDAS_DIR/);
  });

  it('clona desde la carpeta sin tocarla, entrega la rama en ella y sabe si Johan la fusionó o la borró', async () => {
    const ruta = repoDeJohan('tienda-local');
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen, rutaLocal: (r) => (r === 'local:tienda-local' ? ruta : null) });
    const repo = 'local:tienda-local';
    const carpeta = copias.carpetaDe(repo, 'c-5', 'Agregar envío');
    expect(carpeta).toBe(join(raiz, 'corridas', 'local-tienda-local', 'corrida-5-agregar-envio'));
    await copias.preparar(repo, carpeta);
    await copias.rama(carpeta, 'feature/corrida-5-envio');
    writeFileSync(join(carpeta, 'envio.ts'), 'export const gratis = 100000;\n');
    await copias.guardar(carpeta, 'feat: envío gratis');
    const sha = await copias.cabeza(carpeta);
    // La carpeta de Johan sigue en su rama y sin cambios.
    expect(git(ruta, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');

    await copias.entregarLocal(carpeta, 'feature/corrida-5-envio');
    expect(git(ruta, 'branch', '--list', 'feature/corrida-5-envio')).toContain('feature/corrida-5-envio');
    expect(git(ruta, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(ruta, 'envio.ts'))).toBe(false);
    await expect(copias.entregarLocal(carpeta, 'develop')).rejects.toThrow(/nunca/);
    expect(await copias.estadoRamaLocal(repo, 'feature/corrida-5-envio', sha)).toBe('abierta');

    git(ruta, 'switch', 'develop');
    git(ruta, 'merge', '--no-ff', '-m', 'Merge corrida 5', 'feature/corrida-5-envio');
    expect(await copias.estadoRamaLocal(repo, 'feature/corrida-5-envio', sha)).toBe('fusionada');
    git(ruta, 'branch', '-d', 'feature/corrida-5-envio');
    expect(await copias.estadoRamaLocal(repo, 'feature/corrida-5-envio', sha)).toBe('fusionada');

    // La carpeta proyecto también sale de la carpeta local.
    expect(await copias.actualizarProyecto(repo)).toBe('clonado');
    expect(existsSync(join(raiz, 'corridas', 'local-tienda-local', 'proyecto', 'envio.ts'))).toBe(true);
  });

  it('una rama borrada sin fusionar queda como borrada; descartar borra solo esa rama', async () => {
    const ruta = repoDeJohan('otra-local');
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen, rutaLocal: () => ruta });
    const repo = 'local:otra-local';
    const carpeta = copias.carpetaDe(repo, 'c-6', 'Algo');
    await copias.preparar(repo, carpeta);
    await copias.rama(carpeta, 'feature/corrida-6-algo');
    writeFileSync(join(carpeta, 'algo.ts'), 'x\n');
    await copias.guardar(carpeta, 'feat: algo');
    const sha = await copias.cabeza(carpeta);
    await copias.entregarLocal(carpeta, 'feature/corrida-6-algo');
    await copias.borrarRamaLocal(repo, 'feature/corrida-6-algo');
    expect(git(ruta, 'branch', '--list', 'feature/corrida-6-algo')).toBe('');
    expect(git(ruta, 'branch', '--list', 'develop')).toContain('develop');
    expect(await copias.estadoRamaLocal(repo, 'feature/corrida-6-algo', sha)).toBe('borrada');
    await expect(copias.borrarRamaLocal(repo, 'develop')).rejects.toThrow(/nunca/);
  });
});

describe('lo que revisa Martín: el diff de develop desde la última revisión', () => {
  // Un repositorio con un commit viejo (hace 30 días) y dos recientes en develop.
  let origenA: string;
  let trabajo: string;
  const fecha = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const commit = (archivo: string, texto: string, dias: number) => {
    writeFileSync(join(trabajo, archivo), texto);
    git(trabajo, 'add', '.');
    execFileSync('git', ['commit', '-q', '-m', archivo], { cwd: trabajo, env: { ...process.env, GIT_AUTHOR_DATE: fecha(dias), GIT_COMMITTER_DATE: fecha(dias) } });
    return git(trabajo, 'rev-parse', 'HEAD');
  };
  let viejo: string;
  let medio: string;
  beforeAll(() => {
    origenA = join(raiz, 'origen-auditoria');
    const desnudo = join(origenA, 'JohanTaborda', 'revisada.git');
    mkdirSync(desnudo, { recursive: true });
    git(desnudo, 'init', '--bare', '-b', 'main');
    trabajo = join(raiz, 'trabajo-auditoria');
    mkdirSync(trabajo);
    git(trabajo, 'init', '-b', 'develop');
    git(trabajo, 'config', 'user.email', 'prueba@ejemplo.com');
    git(trabajo, 'config', 'user.name', 'Prueba');
    viejo = commit('viejo.ts', 'export const a = 1;\n', 30);
    medio = commit('medio.ts', 'export const b = 2;\n', 3);
    commit('nuevo.ts', 'export const c = 3;\n', 1);
    git(trabajo, 'remote', 'add', 'origin', desnudo);
    git(trabajo, 'push', '-q', 'origin', 'develop');
  });

  it('la carpeta de la revisión va en CORRIDAS_DIR\\<repositorio>\\auditoria-<fecha>', () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok' });
    expect(copias.carpetaAuditoria('JohanTaborda/revisada', '2026-12-18T09:30')).toBe(join(raiz, 'corridas', 'revisada', 'auditoria-20261218'));
  });

  it('desde el último commit revisado trae solo lo nuevo, con sus archivos y la cabeza', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen: origenA });
    const carpeta = await copias.preparar('JohanTaborda/revisada', copias.carpetaAuditoria('JohanTaborda/revisada', '2026-12-18T09:30'));
    const r = await copias.diffDesde(carpeta, medio, 7);
    expect(r.archivos).toEqual(['nuevo.ts']);
    expect(r.diff).toContain('export const c = 3;');
    expect(r.cabeza).toBe(git(carpeta, 'rev-parse', 'HEAD'));
    expect(r.desde).toBe(medio);
  });

  it('sin revisión anterior (o si su commit ya no existe), revisa los de la ventana de días', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen: origenA });
    const carpeta = copias.carpetaAuditoria('JohanTaborda/revisada', '2026-12-18T09:30');
    const r = await copias.diffDesde(carpeta, null, 7);
    expect(r.archivos).toEqual(['medio.ts', 'nuevo.ts']);
    expect(r.desde).toBe(viejo);
    expect((await copias.diffDesde(carpeta, 'f'.repeat(40), 7)).archivos).toEqual(['medio.ts', 'nuevo.ts']);
    // Si todo el repositorio es más nuevo que la ventana, revisa desde el primer commit.
    const todo = await copias.diffDesde(carpeta, null, 60);
    expect(todo.archivos).toEqual(['medio.ts', 'nuevo.ts', 'viejo.ts']);
    expect(todo.desde).toBeNull();
  });

  it('sin cambios desde la última revisión, no hay archivos', async () => {
    const copias = crearCopiasGit({ dir: join(raiz, 'corridas'), token: 'tok', origen: origenA });
    const carpeta = copias.carpetaAuditoria('JohanTaborda/revisada', '2026-12-18T09:30');
    const cabeza = git(carpeta, 'rev-parse', 'HEAD');
    expect(await copias.diffDesde(carpeta, cabeza, 7)).toMatchObject({ archivos: [], diff: '', cabeza });
  });
});
