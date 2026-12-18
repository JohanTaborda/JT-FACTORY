import { describe, expect, it } from 'vitest';
import { argsDocker, argsVista, recortar } from './docker';

describe('Docker para los comandos de los agentes', () => {
  it('monta solo la carpeta de la corrida, node_modules en su volumen y nada del entorno del PC', () => {
    const args = argsDocker({ carpeta: 'C:/corridas/tienda/corrida-7', imagen: 'node:24-bookworm', comando: 'npm test', volumen: 'jtf-c-7', limiteMs: 1000 }, 'jtf-x');
    expect(args.slice(0, 4)).toEqual(['run', '--rm', '--name', 'jtf-x']);
    expect(args).toContain('C:/corridas/tienda/corrida-7:/trabajo');
    expect(args).toContain('jtf-c-7:/trabajo/node_modules');
    expect(args).toContain('no-new-privileges');
    expect(args.slice(-4)).toEqual(['node:24-bookworm', 'sh', '-c', 'npm test']);
    // Solo CI=true y safe.directory (git dentro del contenedor): ningún token del .env.
    expect(args.filter((_, i) => args[i - 1] === '-e')).toEqual(['CI=true', 'GIT_CONFIG_COUNT=1', 'GIT_CONFIG_KEY_0=safe.directory', 'GIT_CONFIG_VALUE_0=*']);
  });

  it('recorta las salidas largas dejando el final', () => {
    expect(recortar('abc', 10)).toBe('abc');
    const r = recortar('x'.repeat(30) + 'FIN', 10);
    expect(r.endsWith('xxxxxxxFIN')).toBe(true);
    expect(r).toMatch(/se omitieron 23 caracteres/);
  });
});

describe('Docker para la vista previa de la pantalla de Proyectos', () => {
  it('corre en segundo plano, solo en 127.0.0.1, con la carpeta montada y sin variables del PC', () => {
    const args = argsVista({ nombre: 'jtf-vista', carpeta: 'C:/corridas/tienda/proyecto', imagen: 'node:24-bookworm', comando: 'npm ci && npx vite --port 5180', volumen: 'jtf-p-tienda-nm', puerto: 5180 });
    expect(args.slice(0, 4)).toEqual(['run', '-d', '--name', 'jtf-vista']);
    expect(args).toContain('127.0.0.1:5180:5180');
    expect(args.join(' ')).toContain('-v C:/corridas/tienda/proyecto:/trabajo -v jtf-p-tienda-nm:/trabajo/node_modules');
    expect(args.slice(-4)).toEqual(['node:24-bookworm', 'sh', '-c', 'npm ci && npx vite --port 5180']);
    // Ninguna variable de entorno del PC: solo las que no son secretas.
    const variables = args.flatMap((a, i) => (args[i - 1] === '-e' ? [a.split('=')[0]] : []));
    expect(variables).toEqual(['NODE_ENV', '__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS']);
    // Vite acepta la dirección .ts.net de Tailscale, para ver la app desde el celular.
    expect(args).toContain('__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.ts.net');
  });
});
