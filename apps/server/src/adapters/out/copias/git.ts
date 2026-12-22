// Adaptador de salida: las copias de trabajo de las corridas con git, en CORRIDAS_DIR. Los tokens
// viajan solo en el entorno del proceso de git (una cabecera de autorización para github.com), nunca
// en la URL ni en los argumentos, así no quedan guardados en la copia ni se ven en la lista de
// procesos. Se lee con el token de lectura y se sube con el de los agentes.
//
// Carpeta local (parte 5c): un repositorio del PC de Johan ("local:<nombre>") se clona desde su
// carpeta, sin tocarla; la corrida le entrega una rama nueva y la fábrica revisa si Johan la fusionó.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { esRepoLocal, nombreDeRepo, numeroDeCorrida } from '@jt/shared';
import { resumenCorto } from '../../../domain/carriles/nombres';
import type { PuertoCopias } from '../../../ports/copias';

const ejecutar = promisify(execFile);
const LIMITE_MS = 5 * 60_000;
const MAX_DIFF = 60_000;
/** El árbol vacío de git: comparar contra él da todo el repositorio. */
const ARBOL_VACIO = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
/** Quién firma los commits de las corridas. */
const AUTOR = ['-c', 'user.name=JT Factory', '-c', 'user.email=fabrica@jt-factory.local'];
const BLOQUEOS = ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'];

export interface OpcionesCopias {
  /** CORRIDAS_DIR: una carpeta por proyecto y, dentro, una por corrida. */
  dir: string;
  /** Token de GitHub para leer el repositorio. */
  token: string;
  /** Token de escritura de los agentes (GITHUB_TOKEN_AGENTES), solo para subir la rama. */
  tokenEscritura?: string;
  /** De dónde se clona; en las pruebas, una carpeta local. */
  origen?: string;
  /** La carpeta del PC de un repositorio "local:<nombre>"; null si ya no está registrada. */
  rutaLocal?: (repo: string) => string | null;
}

/** Nombre corto para una carpeta local: minúsculas, sin tildes y con guiones. */
export const nombreLocal = (carpeta: string) =>
  carpeta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'proyecto';

/** La ruta real (con mayúsculas y nombres largos de Windows), para comparar carpetas. */
const real = (ruta: string) => { try { return realpathSync.native(ruta); } catch { return resolve(ruta); } };

export function crearCopiasGit({ dir, token, tokenEscritura, origen = 'https://github.com', rutaLocal }: OpcionesCopias): PuertoCopias {
  const local = (repo: string) => {
    const ruta = rutaLocal?.(repo);
    if (!ruta) throw new Error(`La carpeta local ${nombreDeRepo(repo)} ya no está registrada en la fábrica.`);
    return ruta;
  };
  const url = (repo: string) => (esRepoLocal(repo) ? local(repo) : `${origen}/${repo}.git`);
  /** La carpeta del repositorio en CORRIDAS_DIR: "tienda" o "local-mi-app" (así no choca con uno de GitHub). */
  const carpetaRepo = (repo: string) => (esRepoLocal(repo) ? `local-${nombreDeRepo(repo)}` : nombreDeRepo(repo));
  const ocultos = [token, tokenEscritura].filter((t): t is string => !!t);
  // Configuración de git solo para este proceso (GIT_CONFIG_*): no se escribe en ningún archivo.
  const entorno = (t: string | undefined): NodeJS.ProcessEnv => {
    const config: [string, string][] = [['core.longpaths', 'true'], ['core.autocrlf', 'false']];
    if (t && origen.startsWith('https://')) {
      config.push([`http.${origen}/.extraheader`, `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${t}`).toString('base64')}`]);
    }
    const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: String(config.length) };
    config.forEach(([k, v], i) => { env[`GIT_CONFIG_KEY_${i}`] = k; env[`GIT_CONFIG_VALUE_${i}`] = v; });
    return env;
  };
  const git = async (args: string[], cwd?: string, t: string | undefined = token) => {
    try {
      const r = await ejecutar('git', args, { cwd, env: entorno(t), timeout: LIMITE_MS, windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
      return r.stdout.toString();
    } catch (e) {
      // El mensaje de git nunca lleva el token (no está en la URL ni en los argumentos), pero por si acaso.
      let detalle = (e as { stderr?: string }).stderr?.toString().trim() || (e instanceof Error ? e.message : String(e));
      for (const o of ocultos) detalle = detalle.replaceAll(o, '***');
      throw new Error(detalle);
    }
  };
  const lineas = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
  const carpetaProyecto = (repo: string) => join(dir, carpetaRepo(repo), 'proyecto');
  /** Un comando de git que solo responde sí o no (por ejemplo, merge-base --is-ancestor). */
  const si = (args: string[], cwd: string) => git(args, cwd).then(() => true, () => false);
  const ramaProtegida = (rama: string) => rama === 'main' || rama === 'develop' || rama === 'master';

  return {
    carpetaDe: (repo, corridaId, resumen) =>
      join(dir, carpetaRepo(repo), `corrida-${numeroDeCorrida(corridaId)}-${resumenCorto(resumen)}`),

    async preparar(repo, carpeta) {
      try {
        if (existsSync(join(carpeta, '.git'))) {
          // Se retoma: la copia sigue con su trabajo; solo trae lo último del repositorio.
          await git(['fetch', '--prune', 'origin'], carpeta);
          return carpeta;
        }
        mkdirSync(dirname(carpeta), { recursive: true });
        await git(['clone', '--no-single-branch', ...(esRepoLocal(repo) ? ['--no-hardlinks'] : []), url(repo), carpeta]);
        await git(['config', 'core.longpaths', 'true'], carpeta);
        // Gitflow: el código vive en develop (main puede tener solo el README). Si el repositorio
        // aún no tiene develop, la copia queda en su rama principal y el paso de la rama lo avisa.
        if ((await git(['branch', '-r', '--list', 'origin/develop'], carpeta)).trim()) {
          await git(['checkout', '-q', '-B', 'develop', 'origin/develop'], carpeta);
        }
        return carpeta;
      } catch (e) {
        throw new Error(`No se pudo clonar ${repo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },

    carpetaAuditoria: (repo, fecha) => join(dir, carpetaRepo(repo), `auditoria-${fecha.slice(0, 10).replaceAll('-', '')}`),

    async diffDesde(carpeta, base, ventanaDias) {
      if (!(await git(['branch', '-r', '--list', 'origin/develop'], carpeta)).trim()) {
        throw new Error('El repositorio no tiene la rama develop: Martín revisa lo que cambió en develop.');
      }
      const cabeza = (await git(['rev-parse', 'origin/develop'], carpeta)).trim();
      const existe = base ? await si(['merge-base', '--is-ancestor', base, cabeza], carpeta) : false;
      const desde = existe ? base : (await git(['rev-list', '-1', `--before=${ventanaDias} days ago`, cabeza], carpeta)).trim() || null;
      // Sin commit de partida: contra el árbol vacío de git (todo el repositorio).
      const partida = desde ?? ARBOL_VACIO;
      const archivos = lineas(await git(['diff', '--name-only', partida, cabeza], carpeta)).sort();
      if (!archivos.length) return { diff: '', archivos, cabeza, desde };
      const resumen = await git(['diff', '--stat', partida, cabeza], carpeta);
      const completo = await git(['diff', partida, cabeza], carpeta);
      const recortado = completo.length > MAX_DIFF ? `${completo.slice(0, MAX_DIFF)}\n[… diff recortado: ${completo.length - MAX_DIFF} caracteres más]` : completo;
      return { diff: `${resumen.trim()}\n\n${recortado}`, archivos, cabeza, desde };
    },

    async rama(carpeta, rama) {
      const actual = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], carpeta)).trim();
      if (actual === rama) return;
      const local = (await git(['branch', '--list', rama], carpeta)).trim();
      if (local) { await git(['checkout', rama], carpeta); return; }
      const develop = (await git(['branch', '-r', '--list', 'origin/develop'], carpeta)).trim();
      if (!develop) throw new Error('El repositorio no tiene la rama develop: créala desde main (Gitflow) y reintenta.');
      await git(['checkout', '-B', rama, 'origin/develop'], carpeta);
    },

    async guardar(carpeta, mensaje, archivos) {
      // Con archivos, solo esos van al commit (por ejemplo, la preparación antes de las pruebas).
      await git(archivos?.length ? ['add', '-A', '--', ...archivos] : ['add', '-A'], carpeta);
      if (!(await git(['diff', '--cached', '--name-only'], carpeta)).trim()) return null;
      await git([...AUTOR, 'commit', '-q', '-m', mensaje], carpeta);
      return (await git(['rev-parse', '--short', 'HEAD'], carpeta)).trim();
    },

    async descartar(carpeta) {
      await git(['reset', '-q', '--hard', 'HEAD'], carpeta);
      await git(['clean', '-q', '-fd'], carpeta);
    },

    async cambiados(carpeta, desde) {
      const seguidos = lineas(await git(['diff', '--name-only', desde], carpeta));
      const nuevos = lineas(await git(['ls-files', '--others', '--exclude-standard'], carpeta));
      return [...new Set([...seguidos, ...nuevos])].sort();
    },

    cabeza: async (carpeta) => (await git(['rev-parse', '--short', 'HEAD'], carpeta)).trim(),

    async diff(carpeta) {
      const resumen = await git(['diff', '--stat', 'origin/develop...HEAD'], carpeta);
      const completo = await git(['diff', 'origin/develop...HEAD'], carpeta);
      const recortado = completo.length > MAX_DIFF ? `${completo.slice(0, MAX_DIFF)}\n[… diff recortado: ${completo.length - MAX_DIFF} caracteres más]` : completo;
      return `${resumen.trim()}\n\n${recortado}`;
    },

    async subir(carpeta, rama) {
      if (!tokenEscritura) throw new Error('Falta GITHUB_TOKEN_AGENTES en el .env: la fábrica no puede subir la rama.');
      if (rama === 'main' || rama === 'develop') throw new Error(`Los agentes nunca suben a ${rama}.`);
      try {
        await git(['push', '-u', 'origin', `${rama}:${rama}`], carpeta, tokenEscritura);
      } catch (e) {
        throw new Error(`No se pudo subir la rama ${rama}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },

    async entregarLocal(carpeta, rama) {
      if (ramaProtegida(rama)) throw new Error(`Los agentes nunca entregan en ${rama}.`);
      try {
        await git(['push', 'origin', `${rama}:${rama}`], carpeta, undefined);
      } catch (e) {
        throw new Error(`No se pudo entregar la rama ${rama} en tu carpeta: ${e instanceof Error ? e.message : String(e)}`);
      }
    },

    async validarLocal(ruta) {
      if (!isAbsolute(ruta)) throw new Error('Escribe la ruta completa de la carpeta (por ejemplo, C:\\Users\\Johan\\mi-app).');
      if (!existsSync(ruta)) throw new Error(`La carpeta ${ruta} no existe.`);
      const desdeFabrica = relative(real(dir), real(ruta));
      if (!desdeFabrica || (!desdeFabrica.startsWith('..') && !isAbsolute(desdeFabrica))) {
        throw new Error('Esa carpeta está dentro de CORRIDAS_DIR, donde trabaja la fábrica: elige la carpeta de tu proyecto.');
      }
      let subir: string;
      try {
        subir = (await git(['rev-parse', '--show-cdup'], ruta)).trim();
      } catch {
        throw new Error(`La carpeta ${ruta} no es un repositorio Git.`);
      }
      // Una carpeta sin .git dentro de otro repositorio (por ejemplo, la carpeta de usuario) también cae aquí.
      if (subir) throw new Error(`La carpeta ${ruta} no es un repositorio Git o es una subcarpeta: elige la carpeta raíz del repositorio, la que tiene .git.`);
      if (!(await si(['rev-parse', '--verify', '--quiet', 'refs/heads/develop'], ruta))) {
        throw new Error('El repositorio no tiene la rama develop: créala desde main (Gitflow) y vuelve a intentarlo.');
      }
      return nombreLocal(real(ruta).split(/[\\/]/).pop() ?? '');
    },

    async estadoRamaLocal(repo, rama, sha) {
      const ruta = local(repo);
      if (await si(['merge-base', '--is-ancestor', sha, 'develop'], ruta)) return 'fusionada';
      return (await si(['rev-parse', '--verify', '--quiet', `refs/heads/${rama}`], ruta)) ? 'abierta' : 'borrada';
    },

    async borrarRamaLocal(repo, rama) {
      if (ramaProtegida(rama)) throw new Error(`La fábrica nunca borra ${rama}.`);
      await git(['branch', '-D', rama], local(repo));
    },

    async borrar(carpeta) {
      await rm(carpeta, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    },

    async actualizarProyecto(repo) {
      const carpeta = carpetaProyecto(repo);
      if (!existsSync(join(carpeta, '.git'))) {
        mkdirSync(dirname(carpeta), { recursive: true });
        await git(['clone', '--branch', 'develop', url(repo), carpeta]);
        await git(['config', 'core.longpaths', 'true'], carpeta);
        return 'clonado';
      }
      // Si Johan editó algo o cambió de rama, la carpeta no se toca.
      const rama = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], carpeta)).trim();
      if (rama !== 'develop' || (await git(['status', '--porcelain'], carpeta)).trim()) return 'sucio';
      await git(['pull', '--ff-only', 'origin', 'develop'], carpeta);
      return 'actualizado';
    },

    async infoProyecto(repo) {
      const carpeta = carpetaProyecto(repo);
      if (!existsSync(join(carpeta, '.git'))) return null;
      const [sha = '', mensaje = '', fecha = ''] = (await git(['log', '-1', '--format=%h%x1f%s%x1f%cI'], carpeta)).trim().split('');
      return { carpeta, commit: { sha, mensaje, fecha } };
    },

    async archivosProyecto(carpeta) {
      const leer = (n: string) => readFile(join(carpeta, n), 'utf8').catch(() => undefined);
      return { fabrica: await leer('fabrica.json'), packageJson: await leer('package.json'), bloqueos: BLOQUEOS.filter((b) => existsSync(join(carpeta, b))) };
    },
  };
}
