// Adaptador de salida: Docker. Cada comando corre en un contenedor nuevo que se borra al terminar,
// con la carpeta de la corrida montada en /trabajo, node_modules en un volumen propio, memoria,
// procesos y privilegios limitados, y un entorno vacío: ningún token llega al contenedor.
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import type { EjecucionContenedor, PuertoContenedor } from '../../../ports/contenedor';

const ejecutarArchivo = promisify(execFile);
/** Lo que se guarda de la salida de un comando (el final, que es donde están los errores). */
export const MAX_SALIDA = 20_000;

/** Argumentos de `docker run` para una ejecución (sin variables de entorno del PC). */
export function argsDocker(e: EjecucionContenedor, nombre: string): string[] {
  return [
    'run', '--rm', '--name', nombre,
    '--memory', '4g', '--cpus', '2', '--pids-limit', '1024',
    '--security-opt', 'no-new-privileges',
    '-v', `${e.carpeta}:/trabajo`,
    ...(e.volumen ? ['-v', `${e.volumen}:/trabajo/node_modules`] : []),
    '-w', '/trabajo',
    '-e', 'CI=true',
    // La copia es de otro dueño dentro del contenedor: git solo la lee con safe.directory.
    '-e', 'GIT_CONFIG_COUNT=1', '-e', 'GIT_CONFIG_KEY_0=safe.directory', '-e', 'GIT_CONFIG_VALUE_0=*',
    e.imagen, 'sh', '-c', e.comando,
  ];
}

/** Recorta una salida larga dejando el final, con un aviso. */
export const recortar = (texto: string, max = MAX_SALIDA) =>
  texto.length > max ? `[… se omitieron ${texto.length - max} caracteres del inicio]\n${texto.slice(-max)}` : texto;

export function crearContenedorDocker(): PuertoContenedor {
  return {
    ejecutar(e) {
      const nombre = `jtf-${randomUUID().slice(0, 12)}`;
      return new Promise((resolver) => {
        // Entorno mínimo para el cliente de Docker: nada de los tokens del .env.
        const env = { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '', USERPROFILE: process.env.USERPROFILE ?? '', HOME: process.env.HOME ?? '', DOCKER_HOST: process.env.DOCKER_HOST ?? '' };
        for (const k of Object.keys(env) as (keyof typeof env)[]) if (!env[k]) delete env[k];
        const hijo = spawn('docker', argsDocker(e, nombre), { env, windowsHide: true });
        let salida = '';
        let agotado = false;
        const guardar = (d: Buffer) => { salida = recortar(salida + d.toString(), MAX_SALIDA * 2); };
        hijo.stdout.on('data', guardar);
        hijo.stderr.on('data', guardar);
        const reloj = setTimeout(() => {
          agotado = true;
          ejecutarArchivo('docker', ['kill', nombre], { env, windowsHide: true }).catch(() => {});
        }, e.limiteMs);
        hijo.on('error', (err) => {
          clearTimeout(reloj);
          resolver({ codigo: -1, salida: `No se pudo ejecutar Docker: ${err.message}. ¿Está abierto Docker Desktop?`, agotado: false });
        });
        hijo.on('close', (codigo) => {
          clearTimeout(reloj);
          resolver({ codigo: codigo ?? -1, salida: recortar(salida), agotado });
        });
      });
    },

    async borrarVolumen(nombre) {
      await ejecutarArchivo('docker', ['volume', 'rm', '-f', nombre], { windowsHide: true }).catch(() => {});
    },
  };
}
