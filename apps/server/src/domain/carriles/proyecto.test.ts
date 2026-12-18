import { describe, expect, it } from 'vitest';
import { comandoVistaPrevia, configProyecto, IMAGEN_BASE } from './proyecto';

describe('cómo se instala y se prueba un proyecto', () => {
  it('fabrica.json manda', () => {
    expect(configProyecto({ fabrica: '{"imagen":"node:22","instalar":"npm i","pruebas":"npm run test:ci"}', bloqueos: [] }))
      .toEqual({ imagen: 'node:22', instalar: 'npm i', pruebas: 'npm run test:ci', vistaPrevia: null });
  });

  it('la vista previa solo sale de fabrica.json, con el puerto puesto en {puerto}', () => {
    const a = { fabrica: '{"vistaPrevia":"npx vite --port {puerto} --host 0.0.0.0"}', packageJson: '{"scripts":{"dev":"vite"}}', bloqueos: ['package-lock.json'] };
    expect(configProyecto(a).vistaPrevia).toBe('npx vite --port {puerto} --host 0.0.0.0');
    expect(comandoVistaPrevia(configProyecto(a), 5180)).toBe('npm ci && npx vite --port 5180 --host 0.0.0.0');
    // Un script "dev" no basta: sin modo de ejemplo declarado no se arranca.
    expect(configProyecto({ packageJson: '{"scripts":{"dev":"vite"}}', bloqueos: [] }).vistaPrevia).toBeNull();
    expect(comandoVistaPrevia(configProyecto({ fabrica: '{"vistaPrevia":"node server.js"}', bloqueos: [] }), 5180)).toBe('node server.js');
  });

  it('sin fabrica.json se detecta por el archivo de bloqueo y el script test', () => {
    const pkg = JSON.stringify({ scripts: { test: 'vitest run' } });
    expect(configProyecto({ packageJson: pkg, bloqueos: ['package-lock.json'] })).toEqual({ imagen: IMAGEN_BASE, instalar: 'npm ci', pruebas: 'npm test', vistaPrevia: null });
    expect(configProyecto({ packageJson: pkg, bloqueos: ['pnpm-lock.yaml'] })).toMatchObject({ instalar: 'corepack enable && pnpm install --frozen-lockfile', pruebas: 'corepack enable && pnpm test' });
    expect(configProyecto({ packageJson: pkg, bloqueos: ['yarn.lock'] })).toMatchObject({ instalar: 'corepack enable && yarn install --immutable', pruebas: 'corepack enable && yarn test' });
    expect(configProyecto({ packageJson: pkg, bloqueos: [] })).toMatchObject({ instalar: 'npm install', pruebas: 'npm test' });
  });

  it('sin script de pruebas ni fabrica.json no hay comando de pruebas', () => {
    expect(configProyecto({ packageJson: '{"scripts":{}}', bloqueos: ['package-lock.json'] }).pruebas).toBeNull();
    expect(configProyecto({ bloqueos: [] })).toEqual({ imagen: IMAGEN_BASE, instalar: null, pruebas: null, vistaPrevia: null });
  });

  it('un fabrica.json roto se ignora y se usa lo detectado', () => {
    expect(configProyecto({ fabrica: '{roto', packageJson: '{"scripts":{"test":"x"}}', bloqueos: ['package-lock.json'] }).instalar).toBe('npm ci');
  });
});
