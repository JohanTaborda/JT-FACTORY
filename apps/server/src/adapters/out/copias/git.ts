// Adaptador de salida: las copias de trabajo de las corridas con git, en CORRIDAS_DIR. El token
// viaja solo en el entorno del proceso de git (una cabecera de autorización para github.com), nunca
// en la URL ni en los argumentos, así no queda guardado en la copia ni se ve en la lista de procesos.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { numeroDeCorrida } from '@jt/shared';
import { resumenCorto } from '../../../domain/carriles/nombres';
import type { PuertoCopias } from '../../../ports/copias';

const ejecutar = promisify(execFile);
const LIMITE_MS = 5 * 60_000;

export interface OpcionesCopias {
  /** CORRIDAS_DIR: una carpeta por proyecto y, dentro, una por corrida. */
  dir: string;
  /** Token de GitHub para leer el repositorio (el de lectura en esta parte de la fase 11). */
  token: string;
  /** De dónde se clona; en las pruebas, una carpeta local. */
  origen?: string;
}

export function crearCopiasGit({ dir, token, origen = 'https://github.com' }: OpcionesCopias): PuertoCopias {
  const url = (repo: string) => `${origen}/${repo}.git`;
  // Configuración de git solo para este proceso (GIT_CONFIG_*): no se escribe en ningún archivo.
  const entorno = (): NodeJS.ProcessEnv => {
    const config: [string, string][] = [['core.longpaths', 'true']];
    if (token && origen.startsWith('https://')) {
      config.push([`http.${origen}/.extraheader`, `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}`]);
    }
    const env: NodeJS.ProcessEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: String(config.length) };
    config.forEach(([k, v], i) => { env[`GIT_CONFIG_KEY_${i}`] = k; env[`GIT_CONFIG_VALUE_${i}`] = v; });
    return env;
  };
  const git = async (args: string[], cwd?: string) => {
    try {
      await ejecutar('git', args, { cwd, env: entorno(), timeout: LIMITE_MS, windowsHide: true });
    } catch (e) {
      // El mensaje de git nunca lleva el token (no está en la URL ni en los argumentos), pero por si acaso.
      const detalle = (e as { stderr?: string }).stderr?.toString().trim() || (e instanceof Error ? e.message : String(e));
      throw new Error(token ? detalle.replaceAll(token, '***') : detalle);
    }
  };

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
        return carpeta;
      } catch (e) {
        throw new Error(`No se pudo clonar ${repo}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}
