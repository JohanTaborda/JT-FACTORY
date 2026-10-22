import { afterEach, describe, expect, it } from 'vitest';
import type { FotoServidor, MensajeMundo } from '@jt/shared';
import type { ResultadoDecision } from '../../../application/despachar-decision';
import { TiempoRealWs } from '../../out/ws/tiempo-real';
import { crearServidor, RUTAS_PUBLICAS } from './servidor';

const FOTO = { metricas: { prsPorRevisar: 1 } } as unknown as FotoServidor;

function montar(opciones: { ahoraMs?: () => number } = {}) {
  const resueltas: [string, string][] = [];
  const tiempoReal = new TiempoRealWs();
  const servidor = crearServidor({
    consultas: { foto: () => FOTO, metricas: () => FOTO.metricas, historial: () => ({ decisiones: [] }) },
    despacharDecision: (id, opcionId): ResultadoDecision => {
      resueltas.push([id, opcionId]);
      return opcionId === 'fusionar' ? { ok: false, codigo: 'no_disponible', fase: 11, mensaje: 'Fusiónalo en GitHub.' } : { ok: true };
    },
    iniciarSesion: (c) => (c === 'correcta' ? { ok: true } : { ok: false, motivo: 'incorrecta' }),
    procesarEventoGithub: () => {},
    secretoSesion: 'un-secreto-de-sesion-de-prueba-de-32-caracteres',
    secretoWebhook: '',
    produccion: false,
    tiempoReal,
    ahoraMs: opciones.ahoraMs,
  });
  return { ...servidor, resueltas, tiempoReal };
}

let abierto: ReturnType<typeof montar> | null = null;
afterEach(async () => { await abierto?.app.close(); abierto = null; });

async function entrar(s: ReturnType<typeof montar>) {
  const r = await s.app.inject({ method: 'POST', url: '/api/login', payload: { contrasena: 'correcta' } });
  expect(r.statusCode).toBe(200);
  const cookie = r.cookies.find((c) => c.name === 'jt_sesion')!;
  return `jt_sesion=${cookie.value}`;
}

describe('sesión', () => {
  it('todas las rutas, menos el login y el webhook, exigen la sesión (incluido el WebSocket)', async () => {
    const s = (abierto = montar());
    await s.app.ready();
    const protegidas = s.rutas.filter((r) => !RUTAS_PUBLICAS.has(`${r.metodo} ${r.url}`) && r.metodo !== 'HEAD');
    expect(protegidas.map((r) => `${r.metodo} ${r.url}`)).toEqual(expect.arrayContaining([
      'GET /api/estado', 'GET /api/metricas', 'GET /api/historial', 'POST /api/decisiones/:id', 'GET /api/ws', 'GET /api/sesion', 'POST /api/logout',
    ]));
    for (const r of protegidas) {
      const res = await s.app.inject({ method: r.metodo as 'GET', url: r.url.replace(':id', 'd-1'), payload: r.metodo === 'POST' ? {} : undefined });
      expect(res.statusCode, `${r.metodo} ${r.url}`).toBe(401);
    }
    // Una ruta que no existe tampoco responde sin sesión.
    expect((await s.app.inject({ method: 'GET', url: '/api/no-existe' })).statusCode).toBe(401);
    await expect(s.app.injectWS('/api/ws')).rejects.toThrow();
  });

  it('el login con contraseña correcta deja una cookie firmada, httpOnly y sameSite strict', async () => {
    const s = (abierto = montar());
    const r = await s.app.inject({ method: 'POST', url: '/api/login', payload: { contrasena: 'correcta' } });
    const cookie = r.cookies.find((c) => c.name === 'jt_sesion')!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(cookie.value).not.toContain('correcta');
    const conSesion = await s.app.inject({ method: 'GET', url: '/api/estado', headers: { cookie: await entrar(s) } });
    expect(conSesion.statusCode).toBe(200);
    expect(conSesion.json()).toEqual(FOTO);
  });

  it('rechaza contraseñas incorrectas, cuerpos inválidos y cookies falsas o vencidas', async () => {
    let ahora = Date.parse('2026-10-20T15:00:00Z');
    const s = (abierto = montar({ ahoraMs: () => ahora }));
    expect((await s.app.inject({ method: 'POST', url: '/api/login', payload: { contrasena: 'mala' } })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'POST', url: '/api/login', payload: { otra: 'cosa' } })).statusCode).toBe(400);
    const falsa = await s.app.inject({ method: 'GET', url: '/api/estado', headers: { cookie: 'jt_sesion=99999999999999' } });
    expect(falsa.statusCode).toBe(401);
    const cookie = await entrar(s);
    ahora += 8 * 24 * 3_600_000;  // la sesión dura 7 días
    expect((await s.app.inject({ method: 'GET', url: '/api/estado', headers: { cookie } })).statusCode).toBe(401);
  });

  it('cerrar sesión borra la cookie', async () => {
    const s = (abierto = montar());
    const r = await s.app.inject({ method: 'POST', url: '/api/logout', headers: { cookie: await entrar(s) } });
    expect(r.statusCode).toBe(200);
    expect(r.cookies.find((c) => c.name === 'jt_sesion')?.value).toBe('');
  });
});

describe('rutas con sesión', () => {
  it('POST /api/decisiones/:id ejecuta la acción y responde con su fase si no está disponible', async () => {
    const s = (abierto = montar());
    const cookie = await entrar(s);
    const ok = await s.app.inject({ method: 'POST', url: '/api/decisiones/d-1', headers: { cookie }, payload: { opcionId: 'archivar' } });
    expect(ok.statusCode).toBe(200);
    const no = await s.app.inject({ method: 'POST', url: '/api/decisiones/d-1', headers: { cookie }, payload: { opcionId: 'fusionar' } });
    expect(no.statusCode).toBe(409);
    expect(no.json()).toMatchObject({ codigo: 'no_disponible', fase: 11 });
    expect((await s.app.inject({ method: 'POST', url: '/api/decisiones/d-1', headers: { cookie }, payload: {} })).statusCode).toBe(400);
    expect(s.resueltas).toEqual([['d-1', 'archivar'], ['d-1', 'fusionar']]);
  });

  it('GET /api/historial devuelve las decisiones que salieron de la bandeja', async () => {
    const s = (abierto = montar());
    const cookie = await entrar(s);
    const r = await s.app.inject({ method: 'GET', url: '/api/historial', headers: { cookie } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ decisiones: [] });
  });

  it('el WebSocket con sesión recibe lo que se publica', async () => {
    const s = (abierto = montar());
    const cookie = await entrar(s);
    const ws = await s.app.injectWS('/api/ws', { headers: { cookie } });
    const llega = new Promise<MensajeMundo>((ok) => ws.once('message', (d: Buffer) => ok(JSON.parse(String(d)))));
    s.tiempoReal.publicar({ tipo: 'notificacion', areaId: 'devsecops', texto: 'hola' });
    expect(await llega).toEqual({ tipo: 'notificacion', areaId: 'devsecops', texto: 'hola' });
    ws.terminate();
  });
});
