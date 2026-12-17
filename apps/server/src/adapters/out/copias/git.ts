// Adaptador de salida: las copias de trabajo de las corridas con git, en CORRIDAS_DIR. Los tokens
// viajan solo en el entorno del proceso de git (una cabecera de autorización para github.com), nunca
// en la URL ni en los argumentos, así no quedan guardados en la copia ni se ven en la lista de
// procesos. Se lee con el token de lectura y se sube con el de los agentes.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { numeroDeCorrida } from '@jt/shared';
import { resumenCorto } from '../../../domain/carriles/nombres';
import type { PuertoCopias } from '../../../ports/copias';

const ejecutar = promisify(execFile);
const LIMITE_MS = 5 * 60_000;
const MAX_DIFF = 60_000;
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
}

export function crearCopiasGit({ dir, token, tokenEscritura, origen = 'https://github.com' }: OpcionesCopias): PuertoCopias {
  const url = (repo: string) => `${origen}/${repo}.git`;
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
  const carpetaProyecto = (repo: string) => join(dir, repo.split('/')[1] ?? repo, 'proyecto');

  return {
    carpetaDe: (repo, corridaId, resumen) =>
      join(dir, repo.split('/')[1] ?? repo, `corrida-${numeroDeCorrida(corridaId)}-${resumenCorto(resumen)}`),

    async preparar(repo, carpeta) {
      try {
        if (existsSync(join(carpeta, '.git'))) {
          // Se retoma: la copia sigue con su trabajo; solo trae lo último del repositorio.
          await git(['fetch', '--prune', 'origin'], carpeta);
          return carpeta;
        }
        mkdirSync(dirname(carpeta), { recursive: true });
        await git(['clone', '--no-single-branch', url(repo), carpeta]);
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

    async rama(carpeta, rama) {
      const actual = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], carpeta)).trim();
      if (actual === rama) return;
      const local = (await git(['branch', '--list', rama], carpeta)).trim();
      if (local) { await git(['checkout', rama], carpeta); return; }
      const develop = (await git(['branch', '-r', '--list', 'origin/develop'], carpeta)).trim();
      if (!develop) throw new Error('El repositorio no tiene la rama develop: créala desde main (Gitflow) y reintenta.');
      await git(['checkout', '-B', rama, 'origin/develop'], carpeta);
    },

    async guardar(carpeta, mensaje) {
      await git(['add', '-A'], carpeta);
      if (!(await git(['status', '--porcelain'], carpeta)).trim()) return null;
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
