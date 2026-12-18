import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { archivoEnv, carpetaClaudeDe, carpetaWebDe, validarEntorno } from './config';

const MINIMO = {
  SESSION_SECRET: 'un-secreto-de-sesion-de-prueba-de-32-caracteres',
  ADMIN_PASSWORD_HASH: 'scrypt$sal$hash',
};

describe('configuración del entorno', () => {
  it('sirve la web compilada en producción o con --servir-web; en desarrollo la sirve Vite', () => {
    const dist = resolve(import.meta.dirname, '../../web/dist');
    expect(carpetaWebDe('production', [])).toBe(dist);
    expect(carpetaWebDe('development', ['node', 'main.ts', '--servir-web'])).toBe(dist);
    expect(carpetaWebDe('development', ['node', 'main.ts'])).toBeUndefined();
  });

  it('lee el .env de FABRICA_ENV_FILE si está definido; si no, el de apps/server', () => {
    expect(archivoEnv({ FABRICA_ENV_FILE: '/opt/fabrica/config/.env' })).toBe('/opt/fabrica/config/.env');
    expect(archivoEnv({})).toBe(resolve(import.meta.dirname, '..', '.env'));
  });

  it('en desarrollo: webhooks en 3001, sin aviso de vida y respaldos dentro de data/', () => {
    const c = validarEntorno(MINIMO);
    expect(c).toMatchObject({ PORT: 8787, HOST: '127.0.0.1', PUERTO_WEBHOOKS: 3001, NODE_ENV: 'development' });
    expect(c.HEALTHCHECK_URL).toBeUndefined();
    expect(c.DIR_RESPALDOS).toBe(resolve(import.meta.dirname, '../../../data/respaldos'));
    expect(c.DATABASE_PATH).toBe(resolve(import.meta.dirname, '../../../data/fabrica.db'));
  });

  it('en producción los respaldos van por defecto a /var/backups/fabrica', () => {
    expect(validarEntorno({ ...MINIMO, NODE_ENV: 'production' }).DIR_RESPALDOS).toBe('/var/backups/fabrica');
  });

  it('respeta las rutas y los puertos del .env', () => {
    const c = validarEntorno({
      ...MINIMO, PUERTO_WEBHOOKS: '3101', DIR_RESPALDOS: '/tmp/r', DATABASE_PATH: '/opt/fabrica/datos/fabrica.db',
      HEALTHCHECK_URL: 'https://hc-ping.com/abc',
    });
    expect(c).toMatchObject({ PUERTO_WEBHOOKS: 3101, DIR_RESPALDOS: '/tmp/r', DATABASE_PATH: '/opt/fabrica/datos/fabrica.db', HEALTHCHECK_URL: 'https://hc-ping.com/abc' });
  });

  it('rechaza un aviso de vida que no es una URL https y nunca muestra los valores', () => {
    expect(() => validarEntorno({ ...MINIMO, HEALTHCHECK_URL: 'hc-ping.com/abc' })).toThrow(/HEALTHCHECK_URL/);
    expect(() => validarEntorno({ ...MINIMO, HEALTHCHECK_URL: 'http://hc-ping.com/abc' })).toThrow(/HEALTHCHECK_URL/);
    try {
      validarEntorno({ SESSION_SECRET: 'corto-y-secreto', ADMIN_PASSWORD_HASH: 'x' });
    } catch (e) {
      expect(String(e)).toMatch(/SESSION_SECRET/);
      expect(String(e)).not.toContain('corto-y-secreto');
    }
  });

  it('AVISOS_CONTACTO: genérico por defecto; solo mailto: o https:', () => {
    expect(validarEntorno(MINIMO).AVISOS_CONTACTO).toBe('mailto:avisos@example.com');
    expect(validarEntorno({ ...MINIMO, AVISOS_CONTACTO: 'https://ejemplo.dev' }).AVISOS_CONTACTO).toBe('https://ejemplo.dev');
    expect(() => validarEntorno({ ...MINIMO, AVISOS_CONTACTO: 'avisos@example.com' })).toThrow(/AVISOS_CONTACTO/);
  });

  it('VISTA_PREVIA_PUERTO: 5180 por defecto, distinto de PORT y de PUERTO_WEBHOOKS', () => {
    expect(validarEntorno(MINIMO).VISTA_PREVIA_PUERTO).toBe(5180);
    expect(validarEntorno({ ...MINIMO, VISTA_PREVIA_PUERTO: '5190' }).VISTA_PREVIA_PUERTO).toBe(5190);
    expect(() => validarEntorno({ ...MINIMO, VISTA_PREVIA_PUERTO: '3001' })).toThrow(/VISTA_PREVIA_PUERTO/);
    expect(() => validarEntorno({ ...MINIMO, VISTA_PREVIA_PUERTO: 'abc' })).toThrow(/VISTA_PREVIA_PUERTO/);
  });

  it('CORRIDAS_DIR: opcional; con valor, la carpeta absoluta de las corridas', () => {
    expect(validarEntorno(MINIMO).CORRIDAS_DIR).toBeUndefined();
    const dir = resolve('/fabrica-corridas');
    expect(validarEntorno({ ...MINIMO, CORRIDAS_DIR: dir }).CORRIDAS_DIR).toBe(dir);
    expect(() => validarEntorno({ ...MINIMO, CORRIDAS_DIR: 'corridas' })).toThrow(/CORRIDAS_DIR/);
  });

  it('GITHUB_REPOS: sin valor, lista vacía (se siguen todos); con valores, dueño/nombre separados por coma', () => {
    expect(validarEntorno(MINIMO).GITHUB_REPOS).toEqual([]);
    expect(validarEntorno({ ...MINIMO, GITHUB_REPOS: ' JohanTaborda/factory-pruebas , JohanTaborda/Iush-Mentor,, ' }).GITHUB_REPOS)
      .toEqual(['JohanTaborda/factory-pruebas', 'JohanTaborda/Iush-Mentor']);
    expect(validarEntorno({ ...MINIMO, GITHUB_REPOS: 'johan/registro_vehiculos.v2' }).GITHUB_REPOS).toEqual(['johan/registro_vehiculos.v2']);
  });

  it('GITHUB_REPOS con un nombre que no es dueño/nombre no se acepta (el error no muestra el valor)', () => {
    for (const malo of ['factory-pruebas', 'johan/a/b', 'https://github.com/johan/a', 'johan/con espacio']) {
      expect(() => validarEntorno({ ...MINIMO, GITHUB_REPOS: malo })).toThrow(/GITHUB_REPOS/);
    }
    try {
      validarEntorno({ ...MINIMO, GITHUB_REPOS: 'nombre-raro-xyz' });
    } catch (e) {
      expect(String(e)).not.toContain('nombre-raro-xyz');
    }
  });

  it('un puerto de webhooks inválido o igual al de la oficina no se acepta', () => {
    expect(() => validarEntorno({ ...MINIMO, PUERTO_WEBHOOKS: 'abc' })).toThrow(/PUERTO_WEBHOOKS/);
    expect(() => validarEntorno({ ...MINIMO, PORT: '3001', PUERTO_WEBHOOKS: '3001' })).toThrow(/PUERTO_WEBHOOKS/);
  });
});

describe('carpeta de Claude', () => {
  it('en producción usa CLAUDE_CONFIG_DIR (la del servicio); en desarrollo siempre data/claude, para no leer la de Johan', () => {
    expect(carpetaClaudeDe(validarEntorno({ ...MINIMO, NODE_ENV: 'production', CLAUDE_CONFIG_DIR: '/opt/fabrica/.claude' }))).toBe('/opt/fabrica/.claude');
    expect(carpetaClaudeDe(validarEntorno({ ...MINIMO, CLAUDE_CONFIG_DIR: 'C:/Users/johan/.claude' }))).toBe(resolve(import.meta.dirname, '../../../data/claude'));
  });
});
