import { describe, expect, it } from 'vitest';
import { configProyecto, IMAGEN_BASE } from './proyecto';

describe('cómo se instala y se prueba un proyecto', () => {
  it('fabrica.json manda', () => {
    expect(configProyecto({ fabrica: '{"imagen":"node:22","instalar":"npm i","pruebas":"npm run test:ci"}', bloqueos: [] }))
      .toEqual({ imagen: 'node:22', instalar: 'npm i', pruebas: 'npm run test:ci' });
  });

  it('sin fabrica.json se detecta por el archivo de bloqueo y el script test', () => {
    const pkg = JSON.stringify({ scripts: { test: 'vitest run' } });
    expect(configProyecto({ packageJson: pkg, bloqueos: ['package-lock.json'] })).toEqual({ imagen: IMAGEN_BASE, instalar: 'npm ci', pruebas: 'npm test' });
    expect(configProyecto({ packageJson: pkg, bloqueos: ['pnpm-lock.yaml'] })).toMatchObject({ instalar: 'corepack enable && pnpm install --frozen-lockfile', pruebas: 'corepack enable && pnpm test' });
    expect(configProyecto({ packageJson: pkg, bloqueos: ['yarn.lock'] })).toMatchObject({ instalar: 'corepack enable && yarn install --immutable', pruebas: 'corepack enable && yarn test' });
    expect(configProyecto({ packageJson: pkg, bloqueos: [] })).toMatchObject({ instalar: 'npm install', pruebas: 'npm test' });
  });

  it('sin script de pruebas ni fabrica.json no hay comando de pruebas', () => {
    expect(configProyecto({ packageJson: '{"scripts":{}}', bloqueos: ['package-lock.json'] }).pruebas).toBeNull();
    expect(configProyecto({ bloqueos: [] })).toEqual({ imagen: IMAGEN_BASE, instalar: null, pruebas: null });
  });

  it('un fabrica.json roto se ignora y se usa lo detectado', () => {
    expect(configProyecto({ fabrica: '{roto', packageJson: '{"scripts":{"test":"x"}}', bloqueos: ['package-lock.json'] }).instalar).toBe('npm ci');
  });
});
