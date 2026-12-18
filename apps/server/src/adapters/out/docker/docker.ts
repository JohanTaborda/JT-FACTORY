// Adaptador de salida: Docker. Cada comando corre en un contenedor nuevo que se borra al terminar,
// con la carpeta de la corrida montada en /trabajo, node_modules en un volumen propio, memoria,
// procesos y privilegios limitados, y un entorno vacío: ningún token llega al contenedor.
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import type { EjecucionContenedor, PuertoContenedor } from '../../../ports/contenedor';
import type { ArranqueVista, PuertoVistaPrevia } from '../../../ports/vista-previa';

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

/**
 * Argumentos de `docker run` para la vista previa: en segundo plano, con el puerto publicado solo en
 * 127.0.0.1 y sin variables del PC (ningún token, ni el .env). No lleva --rm, para poder leer la
 * salida si se detiene; detener() lo borra.
 */
export function argsVista(a: ArranqueVista): string[] {
  return [
    'run', '-d', '--name', a.nombre,
    '--memory', '4g', '--cpus', '2', '--pids-limit', '1024',
    '--security-opt', 'no-new-privileges',
    '-p', `127.0.0.1:${a.puerto}:${a.puerto}`,
    '-v', `${a.carpeta}:/trabajo`,
    '-v', `${a.volumen}:/trabajo/node_modules`,
    '-w', '/trabajo',
    '-e', 'NODE_ENV=development',
    // Vite solo atiende a localhost; también la dirección .ts.net, para abrirla desde el celular.
    '-e', '__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.ts.net',
    a.imagen, 'sh', '-c', a.comando,
  ];
}

/** Recorta una salida larga dejando el final, con un aviso. */
export const recortar = (texto: string, max = MAX_SALIDA) =>
  texto.length > max ? `[… se omitieron ${texto.length - max} caracteres del inicio]\n${texto.slice(-max)}` : texto;

/** Entorno mínimo para el cliente de Docker: nada de los tokens del .env. */
function entornoDocker() {
  const env = { PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '', USERPROFILE: process.env.USERPROFILE ?? '', HOME: process.env.HOME ?? '', DOCKER_HOST: process.env.DOCKER_HOST ?? '' };
  for (const k of Object.keys(env) as (keyof typeof env)[]) if (!env[k]) delete env[k];
  return env;
}

export function crearContenedorDocker(): PuertoContenedor {
  return {
    ejecutar(e) {
      const nombre = `jtf-${randomUUID().slice(0, 12)}`;
      return new Promise((resolver) => {
        const env = entornoDocker();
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

/** La vista previa de la pantalla de Proyectos en Docker. */
export function crearVistaPreviaDocker(): PuertoVistaPrevia {
  const docker = (args: string[], timeout = 60_000) => ejecutarArchivo('docker', args, { env: entornoDocker(), windowsHide: true, timeout, maxBuffer: 5 * 1024 * 1024 });
  return {
    async arrancar(a) {
      await docker(['rm', '-f', a.nombre]).catch(() => {});
      try {
        await docker(argsVista(a), 300_000);
      } catch (e) {
        throw new Error((e as { stderr?: string }).stderr?.toString().trim() || (e instanceof Error ? e.message : String(e)));
      }
    },
    async detener(nombre) {
      await docker(['rm', '-f', nombre]).catch(() => {});
    },
    async corriendo(nombre) {
      const r = await docker(['inspect', '-f', '{{.State.Running}}', nombre]).catch(() => null);
      return r?.stdout.toString().trim() === 'true';
    },
    async salida(nombre) {
      const r = await docker(['logs', '--tail', '40', nombre]).catch(() => null);
      return r ? recortar(`${r.stdout.toString()}${r.stderr.toString()}`, 4000) : '';
    },
    async responde(puerto) {
      try {
        const r = await fetch(`http://127.0.0.1:${puerto}/`, { signal: AbortSignal.timeout(2000), redirect: 'manual' });
        return r.status > 0 && r.status < 500;
      } catch {
        return false;
      }
    },
  };
}
