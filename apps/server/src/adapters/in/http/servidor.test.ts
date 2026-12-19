import { createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import type { FotoServidor, MensajeMundo } from '@jt/shared';
import type { ResultadoDecision } from '../../../application/despachar-decision';
import type { Salud } from '../../../application/salud';
import { ErrorAsistente } from '../../../application/ia/asistente';
import { TiempoRealWs } from '../../out/ws/tiempo-real';
import type { RutasIA } from './ia';
import type { RutasCarriles } from './carriles';
import type { RutasProyectos } from './proyectos';
import type { RutasAuditoria } from './auditoria';
import type { RutasAvisos } from './avisos';
import { ErrorProyectos } from '../../../application/proyectos';
import { ErrorCarriles } from '../../../application/carriles/carriles';
import { crearServidor, RUTAS_PUBLICAS } from './servidor';

const FOTO = { metricas: { prsPorRevisar: 1 } } as unknown as FotoServidor;

function montar(opciones: { ahoraMs?: () => number; produccion?: boolean; carpetaWeb?: string; salud?: () => Salud; secretoWebhook?: string; carriles?: RutasCarriles; proyectos?: RutasProyectos; avisos?: RutasAvisos; auditoria?: RutasAuditoria } = {}) {
  const resueltas: [string, string][] = [];
  const eventos: unknown[] = [];
  const tiempoReal = new TiempoRealWs();
  const servidor = crearServidor({
    consultas: { foto: () => FOTO, metricas: () => FOTO.metricas, historial: () => ({ decisiones: [] }) },
    despacharDecision: (id, opcionId): ResultadoDecision => {
      resueltas.push([id, opcionId]);
      return opcionId === 'fusionar' ? { ok: false, codigo: 'no_disponible', fase: 11, mensaje: 'Fusiónalo en GitHub.' } : { ok: true };
    },
    iniciarSesion: (c) => (c === 'correcta' ? { ok: true } : { ok: false, motivo: 'incorrecta' }),
    procesarEventoGithub: (e) => { eventos.push(e); },
    secretoSesion: 'un-secreto-de-sesion-de-prueba-de-32-caracteres',
    secretoWebhook: opciones.secretoWebhook ?? '',
    produccion: opciones.produccion ?? false,
    tiempoReal,
    salud: opciones.salud ?? (() => ({ estado: 'ok', version: '0.10.0', base: 'ok' })),
    carpetaWeb: opciones.carpetaWeb,
    ahoraMs: opciones.ahoraMs,
    carriles: opciones.carriles,
    proyectos: opciones.proyectos,
    avisos: opciones.avisos,
    auditoria: opciones.auditoria,
  });
  return { ...servidor, resueltas, tiempoReal, eventos };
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
  it('todas las rutas de la API, menos el login y el webhook, exigen la sesión (incluido el WebSocket)', async () => {
    const s = (abierto = montar({ carpetaWeb: web() }));
    await s.app.ready();
    // Fuera de /api solo están /salud y la web compilada, que no tienen datos.
    const fueraDeApi = [...new Set(s.rutas.filter((r) => !r.url.startsWith('/api/')).map((r) => r.url))];
    expect(fueraDeApi.sort()).toEqual(['/*', '/salud']);
    const protegidas = s.rutas.filter((r) => r.url.startsWith('/api/') && !RUTAS_PUBLICAS.has(`${r.metodo} ${r.url}`) && r.metodo !== 'HEAD');
    expect(protegidas.map((r) => `${r.metodo} ${r.url}`)).toEqual(expect.arrayContaining([
      'GET /api/estado', 'GET /api/metricas', 'GET /api/historial', 'POST /api/decisiones/:id', 'GET /api/ws', 'GET /api/sesion', 'POST /api/logout',
    ]));
    for (const r of protegidas) {
      const res = await s.app.inject({ method: r.metodo as 'GET', url: r.url.replace(':id', 'd-1'), payload: r.metodo === 'POST' ? {} : undefined });
      expect(res.statusCode, `${r.metodo} ${r.url}`).toBe(401);
    }
    // Una ruta de la API que no existe tampoco responde sin sesión (ni cae en la web).
    expect((await s.app.inject({ method: 'GET', url: '/api/no-existe' })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'GET', url: '/api/no-existe', headers: { cookie: await entrar(s) } })).statusCode).toBe(404);
    await expect(s.app.injectWS('/api/ws')).rejects.toThrow();
  });

  it('el login con contraseña correcta deja una cookie firmada, httpOnly y sameSite strict; en el PC sin Secure, para funcionar sin HTTPS', async () => {
    const s = (abierto = montar());
    const r = await s.app.inject({ method: 'POST', url: '/api/login', payload: { contrasena: 'correcta' } });
    const cookie = r.cookies.find((c) => c.name === 'jt_sesion')!;
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(cookie.secure).toBeFalsy();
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

describe('rutas de IA', () => {
  function conIa() {
    const ia: RutasIA = {
      async conversar(id, texto, alFragmento) {
        if (id === 'nadie') throw new ErrorAsistente('nadie no conversa con IA.', 404);
        for (const t of ['Hola ', 'Johan']) alFragmento?.(t);
        return { rol: 'coordinador', autorId: id, texto: `Hola Johan (${texto})`, fecha: '2026-10-20T10:00' };
      },
      cerrar: async () => ({ memorias: 2 }),
      opinion: async () => ({ veredicto: 'buena', razones: ['r'], riesgos: ['x'], recomendacion: 'y' }),
      convocar: (participantes) => ({ id: 'j-1', participantes, estado: 'convocando', mensajes: [], inicio: '2026-10-20T10:00' }),
      async mensajeJunta(_id, _t, alFragmento, opciones) {
        alFragmento?.('mariana', 'Yo '); alFragmento?.('mariana', 'opino'); alFragmento?.('luisa', 'Yo también');
        if (opciones?.aclaraciones !== false) {
          opciones?.alRevision?.();
          opciones?.alPregunta?.({ rol: 'coordinador', autorId: 'mariana', paraId: 'luisa', aclaracion: 'pregunta', texto: '¿Cambia la fecha?', fecha: '2026-10-20T10:00' });
          alFragmento?.('luisa', 'Sí', 'mariana');
        }
        return { id: 'j-1', participantes: ['mariana', 'luisa'], estado: 'en_curso', mensajes: [], inicio: '2026-10-20T10:00' };
      },
      terminarJunta: () => ({
        junta: { id: 'j-1', participantes: [], estado: 'terminada', mensajes: [], inicio: '2026-10-20T10:00', resumenEstado: 'generando' },
        resumen: new Promise(() => {}),        // el resumen sigue en segundo plano: la respuesta no lo espera
      }),
      generarResumen(id) {
        if (id !== 'j-1') throw new ErrorAsistente('La junta no existe.', 404);
        return { junta: { id: 'j-1', participantes: [], estado: 'terminada', mensajes: [], inicio: '2026-10-20T10:00', resumenEstado: 'generando' }, resumen: new Promise(() => {}) };
      },
      historialJuntas: () => [{ id: 'j-1', tema: 'Delta', inicio: '2026-10-20T10:00', fin: '2026-10-20T10:30', duracionMin: 30, participantes: ['mariana'], resumenEstado: 'listo' }],
      corregirSupuesto(decisionId, indice, texto) {
        if (!texto.trim()) throw new ErrorAsistente('Escribe la corrección.', 400);
        return { id: decisionId, supuestos: [{ autorId: 'mariana', texto: 'x', correccion: { texto, fecha: String(indice) } }] } as unknown as ReturnType<RutasIA['corregirSupuesto']>;
      },
      revisarConCorreccion: async (decisionId) => ({ id: decisionId }) as unknown as ReturnType<RutasIA['corregirSupuesto']>,
      conversacion(id) {
        if (id !== 'c-1') throw new ErrorAsistente('La conversación no existe.', 404);
        return { id: 'c-1', coordinadorId: 'mariana', mensajes: [], resumida: true };
      },
      eliminarJunta(id) {
        if (id === 'j-activa') throw new ErrorAsistente('No se puede eliminar una junta en curso.', 409);
        if (id !== 'j-1') throw new ErrorAsistente('La junta no existe.', 404);
        return { memorias: 2 };
      },
      junta(id) {
        if (id !== 'j-1') throw new ErrorAsistente('La junta no existe.', 404);
        return { id: 'j-1', participantes: ['mariana'], estado: 'terminada', mensajes: [], inicio: '2026-10-20T10:00' };
      },
      verificarClaude: async () => ({ github: 'ok', claude: 'ok' }),
    };
    const servidor = crearServidor({
      consultas: { foto: () => FOTO, metricas: () => FOTO.metricas, historial: () => ({ decisiones: [] }) },
      despacharDecision: () => ({ ok: true }),
      iniciarSesion: (c) => (c === 'correcta' ? { ok: true } : { ok: false, motivo: 'incorrecta' }),
      procesarEventoGithub: () => {},
      secretoSesion: 'un-secreto-de-sesion-de-prueba-de-32-caracteres',
      secretoWebhook: '',
      produccion: false,
      tiempoReal: new TiempoRealWs(),
      salud: () => ({ estado: 'ok', version: '0.10.0', base: 'ok' }),
      ia,
    });
    return { ...servidor, resueltas: [], tiempoReal: new TiempoRealWs(), eventos: [] } as ReturnType<typeof montar>;
  }
  const eventos = (cuerpo: string) => cuerpo.split('\n\n').filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, '')));

  it('todas exigen la sesión', async () => {
    const s = (abierto = conIa());
    for (const url of ['/api/chat/mariana', '/api/chat/mariana/opinion', '/api/chat/mariana/cerrar', '/api/juntas', '/api/juntas/j-1/mensajes', '/api/juntas/j-1/terminar', '/api/servidor/verificar-claude']) {
      expect((await s.app.inject({ method: 'POST', url, payload: {} })).statusCode, url).toBe(401);
    }
  });

  it('el chat responde por partes (SSE) y termina con el mensaje completo', async () => {
    const s = (abierto = conIa());
    const cookie = await entrar(s);
    const r = await s.app.inject({ method: 'POST', url: '/api/chat/mariana', headers: { cookie }, payload: { texto: '¿Cómo vamos?' } });
    expect(r.headers['content-type']).toContain('text/event-stream');
    expect(eventos(r.body)).toEqual([
      { tipo: 'fragmento', texto: 'Hola ' }, { tipo: 'fragmento', texto: 'Johan' },
      { tipo: 'fin', mensaje: { rol: 'coordinador', autorId: 'mariana', texto: 'Hola Johan (¿Cómo vamos?)', fecha: '2026-10-20T10:00' } },
    ]);
    const malo = await s.app.inject({ method: 'POST', url: '/api/chat/nadie', headers: { cookie }, payload: { texto: 'hola' } });
    expect(eventos(malo.body)).toEqual([{ tipo: 'error', mensaje: 'nadie no conversa con IA.' }]);
    expect((await s.app.inject({ method: 'POST', url: '/api/chat/mariana', headers: { cookie }, payload: { texto: '' } })).statusCode).toBe(400);
  });

  it('la junta avisa de quién es cada turno y entrega sus partes', async () => {
    const s = (abierto = conIa());
    const cookie = await entrar(s);
    expect((await s.app.inject({ method: 'POST', url: '/api/juntas', headers: { cookie }, payload: { participantes: ['mariana', 'luisa'], tema: 'Delta' } })).json())
      .toMatchObject({ junta: { id: 'j-1', participantes: ['mariana', 'luisa'] } });
    const r = await s.app.inject({ method: 'POST', url: '/api/juntas/j-1/mensajes', headers: { cookie }, payload: { texto: '¿Lanzamos?' } });
    expect(eventos(r.body)).toEqual([
      { tipo: 'turno', autorId: 'mariana' }, { tipo: 'fragmento', autorId: 'mariana', texto: 'Yo ' }, { tipo: 'fragmento', autorId: 'mariana', texto: 'opino' },
      { tipo: 'turno', autorId: 'luisa' }, { tipo: 'fragmento', autorId: 'luisa', texto: 'Yo también' },
      { tipo: 'revision' },
      { tipo: 'pregunta', mensaje: { rol: 'coordinador', autorId: 'mariana', paraId: 'luisa', aclaracion: 'pregunta', texto: '¿Cambia la fecha?', fecha: '2026-10-20T10:00' } },
      // Luisa ya tenía el turno, pero ahora responde a Mariana: es un turno nuevo.
      { tipo: 'turno', autorId: 'luisa', paraId: 'mariana' }, { tipo: 'fragmento', autorId: 'luisa', paraId: 'mariana', texto: 'Sí' },
      { tipo: 'fin' },
    ]);
    const sin = await s.app.inject({ method: 'POST', url: '/api/juntas/j-1/mensajes', headers: { cookie }, payload: { texto: '¿Lanzamos?', aclaraciones: false } });
    expect(eventos(sin.body).map((e) => e.tipo)).toEqual(['turno', 'fragmento', 'fragmento', 'turno', 'fragmento', 'fin']);
    expect((await s.app.inject({ method: 'POST', url: '/api/juntas', headers: { cookie }, payload: { participantes: [] } })).statusCode).toBe(400);
  });

  it('terminar responde sin esperar el resumen; el historial y el detalle de una junta se leen con la sesión', async () => {
    const s = (abierto = conIa());
    for (const url of ['/api/juntas', '/api/juntas/j-1']) expect((await s.app.inject({ method: 'GET', url })).statusCode, url).toBe(401);
    const cookie = await entrar(s);
    expect((await s.app.inject({ method: 'POST', url: '/api/juntas/j-1/terminar', headers: { cookie } })).json())
      .toMatchObject({ junta: { estado: 'terminada', resumenEstado: 'generando' } });
    expect((await s.app.inject({ method: 'GET', url: '/api/juntas', headers: { cookie } })).json()).toMatchObject({ juntas: [{ id: 'j-1', duracionMin: 30 }] });
    expect((await s.app.inject({ method: 'GET', url: '/api/juntas/j-1', headers: { cookie } })).json()).toMatchObject({ junta: { id: 'j-1' } });
    const nada = await s.app.inject({ method: 'GET', url: '/api/juntas/j-9', headers: { cookie } });
    expect([nada.statusCode, nada.json()]).toEqual([404, { error: 'La junta no existe.' }]);
    expect((await s.app.inject({ method: 'POST', url: '/api/juntas/j-1/resumen' })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'POST', url: '/api/juntas/j-1/resumen', headers: { cookie } })).json())
      .toMatchObject({ junta: { resumenEstado: 'generando' } });     // responde sin esperar el resumen
    expect((await s.app.inject({ method: 'POST', url: '/api/juntas/j-9/resumen', headers: { cookie } })).statusCode).toBe(404);
    expect((await s.app.inject({ method: 'POST', url: '/api/decisiones/pj/supuestos/0/corregir', payload: { texto: '5 clientes' } })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'POST', url: '/api/decisiones/pj/supuestos/0/corregir', headers: { cookie }, payload: { texto: '5 clientes' } })).json())
      .toMatchObject({ decision: { id: 'pj', supuestos: [{ correccion: { texto: '5 clientes' } }] } });
    expect((await s.app.inject({ method: 'POST', url: '/api/decisiones/pj/supuestos/0/corregir', headers: { cookie }, payload: { texto: ' ' } })).statusCode).toBe(400);
    expect((await s.app.inject({ method: 'POST', url: '/api/decisiones/pj/supuestos/0/revisar', headers: { cookie } })).json()).toMatchObject({ decision: { id: 'pj' } });
    expect((await s.app.inject({ method: 'GET', url: '/api/conversaciones/c-1' })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'GET', url: '/api/conversaciones/c-1', headers: { cookie } })).json()).toMatchObject({ conversacion: { id: 'c-1' } });
    expect((await s.app.inject({ method: 'GET', url: '/api/conversaciones/c-9', headers: { cookie } })).statusCode).toBe(404);
    expect((await s.app.inject({ method: 'DELETE', url: '/api/juntas/j-1' })).statusCode).toBe(401);
    expect((await s.app.inject({ method: 'DELETE', url: '/api/juntas/j-1', headers: { cookie } })).json()).toEqual({ memorias: 2 });
    const activa = await s.app.inject({ method: 'DELETE', url: '/api/juntas/j-activa', headers: { cookie } });
    expect([activa.statusCode, activa.json()]).toEqual([409, { error: 'No se puede eliminar una junta en curso.' }]);
  });

  it('opinión, cerrar y verificar la conexión responden JSON', async () => {
    const s = (abierto = conIa());
    const cookie = await entrar(s);
    expect((await s.app.inject({ method: 'POST', url: '/api/chat/mariana/opinion', headers: { cookie }, payload: { idea: 'X' } })).json()).toMatchObject({ opinion: { veredicto: 'buena' } });
    expect((await s.app.inject({ method: 'POST', url: '/api/chat/mariana/cerrar', headers: { cookie } })).json()).toEqual({ memorias: 2 });
    expect((await s.app.inject({ method: 'POST', url: '/api/servidor/verificar-claude', headers: { cookie } })).json()).toEqual({ servidor: { github: 'ok', claude: 'ok' } });
  });
});

const carpetasWeb: string[] = [];
afterAll(() => carpetasWeb.forEach((d) => rmSync(d, { recursive: true, force: true })));
/** Una web compilada mínima, como la que deja `pnpm build` en apps/web/dist. */
function web() {
  const dir = mkdtempSync(join(tmpdir(), 'jt-web-'));
  carpetasWeb.push(dir);
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Oficina Factory</title>');
  writeFileSync(join(dir, 'assets', 'app-abc123.js'), 'console.log(1)');
  return dir;
}

describe('rutas de los carriles', () => {
  const pedidos: unknown[] = [];
  const carriles: RutasCarriles = {
    repos: () => ['johan/tienda'],
    recibir: (p) => {
      pedidos.push(p);
      if (p.repo === 'johan/otro') throw new ErrorCarriles('El repositorio johan/otro no está en el seguimiento de la fábrica.');
      return { peticion: { id: 'p-1' }, corrida: { id: 'c-1' } } as ReturnType<RutasCarriles['recibir']>;
    },
    accionBrief: (id, accion) => {
      if (id === 'vieja') throw new ErrorCarriles('El brief de esta petición ya salió hacia el área.', 409);
      return { id, brief: { estado: 'enviado', accion: accion.accion } } as unknown as ReturnType<RutasCarriles['accionBrief']>;
    },
    pantalla: async (id, archivo) => (id === 'c-3' && archivo === 'pantalla-1.png' ? new Uint8Array([137, 80, 78, 71]) : null),
    subirAdjunto: async (nombre, datos) => {
      if (nombre.endsWith('.exe')) throw new ErrorCarriles(`«${nombre}» no se puede adjuntar.`, 415);
      return { id: 'a-0000000000000001', nombre, tipo: 'image/png', tamano: datos.length };
    },
    adjuntosDelPedido: async (ids) => {
      if (ids.includes('a-9999999999999999')) throw new ErrorCarriles('Un adjunto ya no está en la fábrica: vuelve a adjuntarlo.');
      return ids.map((id) => ({ id, nombre: 'captura.png', tipo: 'image/png', tamano: 3 }));
    },
    subirZip: async (nombre, datos) => {
      if (!nombre.endsWith('.zip')) throw new ErrorCarriles(`«${nombre}» no es un .zip.`, 415);
      return { id: 'a-00000000000000z1', nombre, tipo: 'application/zip', tamano: datos.length };
    },
    zipDelPedido: async (id) => ({ id, nombre: 'mi-app.zip', tipo: 'application/zip', tamano: 4 }),
    carpetasLocales: () => [{ repo: 'local:mi-app', ruta: 'C:/proyectos/mi-app' }],
    agregarCarpetaLocal: async (ruta) => {
      if (ruta.includes('sin-git')) throw new ErrorCarriles('La carpeta no es un repositorio Git.');
      return { repo: 'local:mi-app', ruta };
    },
  };

  it('POST /api/adjuntos recibe el archivo crudo con su nombre, con sesión', async () => {
    const s = (abierto = montar({ carriles }));
    const sin = await s.app.inject({ method: 'POST', url: '/api/adjuntos', headers: { 'content-type': 'application/octet-stream', 'x-nombre': 'a.png' }, payload: Buffer.from([1, 2, 3]) });
    expect(sin.statusCode).toBe(401);
    const cookie = await entrar(s);
    const ok = await s.app.inject({ method: 'POST', url: '/api/adjuntos', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': encodeURIComponent('Captura ñ.png') }, payload: Buffer.from([1, 2, 3]) });
    expect([ok.statusCode, ok.json()]).toEqual([201, { adjunto: { id: 'a-0000000000000001', nombre: 'Captura ñ.png', tipo: 'image/png', tamano: 3 } }]);
    const exe = await s.app.inject({ method: 'POST', url: '/api/adjuntos', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': 'a.exe' }, payload: Buffer.from([1]) });
    expect([exe.statusCode, exe.json()]).toEqual([415, { error: '«a.exe» no se puede adjuntar.' }]);
    const sinNombre = await s.app.inject({ method: 'POST', url: '/api/adjuntos', headers: { cookie, 'content-type': 'application/octet-stream' }, payload: Buffer.from([1]) });
    expect(sinNombre.statusCode).toBe(400);
    const cincoMb = await s.app.inject({ method: 'POST', url: '/api/adjuntos', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': 'm.png' }, payload: Buffer.alloc(5 * 1024 * 1024) });
    expect(cincoMb.statusCode).toBe(201);
    const grande = await s.app.inject({ method: 'POST', url: '/api/adjuntos', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': 'g.png' }, payload: Buffer.alloc(10 * 1024 * 1024 + 2) });
    expect([grande.statusCode, grande.json().error]).toEqual([413, expect.stringContaining('10 MB')]);
  });

  it('POST /api/peticiones junta los adjuntos subidos por su id', async () => {
    const s = (abierto = montar({ carriles }));
    const cookie = await entrar(s);
    const ok = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'Mira la captura', modo: 'ajuste', repo: 'johan/tienda', adjuntos: ['a-0000000000000001'] } });
    expect(ok.statusCode).toBe(201);
    expect(pedidos.at(-1)).toEqual({ texto: 'Mira la captura', modo: 'ajuste', repo: 'johan/tienda', revisar: false, archivos: [{ id: 'a-0000000000000001', nombre: 'captura.png', tipo: 'image/png', tamano: 3 }] });
    const vieja = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'x', modo: 'ajuste', repo: 'johan/tienda', adjuntos: ['a-9999999999999999'] } });
    expect([vieja.statusCode, vieja.json().error]).toEqual([400, expect.stringContaining('vuelve a adjuntarlo')]);
  });

  it('POST /api/zip recibe el ZIP crudo y el pedido lo junta por su id', async () => {
    const s = (abierto = montar({ carriles }));
    const cookie = await entrar(s);
    const ok = await s.app.inject({ method: 'POST', url: '/api/zip', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': 'mi-app.zip' }, payload: Buffer.from([80, 75, 3, 4]) });
    expect([ok.statusCode, ok.json().zip]).toEqual([201, { id: 'a-00000000000000z1', nombre: 'mi-app.zip', tipo: 'application/zip', tamano: 4 }]);
    const rar = await s.app.inject({ method: 'POST', url: '/api/zip', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': 'a.rar' }, payload: Buffer.from([1]) });
    expect(rar.statusCode).toBe(415);
    const grande = await s.app.inject({ method: 'POST', url: '/api/zip', headers: { cookie, 'content-type': 'application/octet-stream', 'x-nombre': 'g.zip' }, payload: Buffer.alloc(100 * 1024 * 1024 + 2) });
    expect([grande.statusCode, grande.json().error]).toEqual([413, expect.stringContaining('100 MB')]);
    const pedido = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'Importa', modo: 'nuevo', repo: 'johan/tienda', zip: 'a-00000000000000z1' } });
    expect(pedido.statusCode).toBe(201);
    expect(pedidos.at(-1)).toMatchObject({ zip: { id: 'a-00000000000000z1', nombre: 'mi-app.zip' } });
  });

  it('carpetas locales: se listan, se registran con su ruta y un pedido puede ir a una de ellas', async () => {
    const s = (abierto = montar({ carriles }));
    expect((await s.app.inject({ method: 'GET', url: '/api/carpetas-locales' })).statusCode).toBe(401);
    const cookie = await entrar(s);
    const lista = await s.app.inject({ method: 'GET', url: '/api/carpetas-locales', headers: { cookie } });
    expect(lista.json()).toEqual({ carpetas: [{ repo: 'local:mi-app', ruta: 'C:/proyectos/mi-app' }] });
    const ok = await s.app.inject({ method: 'POST', url: '/api/carpetas-locales', headers: { cookie }, payload: { ruta: 'C:/proyectos/mi-app' } });
    expect([ok.statusCode, ok.json()]).toEqual([201, { carpeta: { repo: 'local:mi-app', ruta: 'C:/proyectos/mi-app' } }]);
    const mala = await s.app.inject({ method: 'POST', url: '/api/carpetas-locales', headers: { cookie }, payload: { ruta: 'C:/sin-git' } });
    expect([mala.statusCode, mala.json()]).toEqual([400, { error: 'La carpeta no es un repositorio Git.' }]);
    const vacia = await s.app.inject({ method: 'POST', url: '/api/carpetas-locales', headers: { cookie }, payload: {} });
    expect(vacia.statusCode).toBe(400);
    const pedido = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'Algo', modo: 'ajuste', repo: 'local:mi-app' } });
    expect(pedido.statusCode).toBe(201);
  });

  it('GET /api/corridas/:id/pantallas/:archivo sirve la imagen del diseño, con sesión y solo nombres válidos', async () => {
    const s = (abierto = montar({ carriles }));
    expect((await s.app.inject({ method: 'GET', url: '/api/corridas/c-3/pantallas/pantalla-1.png' })).statusCode).toBe(401);
    const cookie = await entrar(s);
    const r = await s.app.inject({ method: 'GET', url: '/api/corridas/c-3/pantallas/pantalla-1.png', headers: { cookie } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.rawPayload).toEqual(Buffer.from([137, 80, 78, 71]));
    for (const url of ['/api/corridas/c-3/pantallas/pantalla-2.png', '/api/corridas/c-3/pantallas/..%2F..%2Ffabrica.db', '/api/corridas/x/pantallas/pantalla-1.png']) {
      expect((await s.app.inject({ method: 'GET', url, headers: { cookie } })).statusCode, url).toBe(404);
    }
  });

  it('todas exigen la sesión', async () => {
    const s = (abierto = montar({ carriles }));
    for (const [method, url] of [['GET', '/api/repos'], ['POST', '/api/peticiones'], ['POST', '/api/peticiones/p-1/brief']] as const) {
      expect((await s.app.inject({ method, url, payload: method === 'POST' ? {} : undefined })).statusCode, url).toBe(401);
    }
  });

  it('GET /api/repos devuelve los repositorios para elegir', async () => {
    const s = (abierto = montar({ carriles }));
    const r = await s.app.inject({ method: 'GET', url: '/api/repos', headers: { cookie: await entrar(s) } });
    expect(r.json()).toEqual({ repos: ['johan/tienda'] });
  });

  it('POST /api/peticiones valida el cuerpo, crea la petición (201) y explica los rechazos', async () => {
    const s = (abierto = montar({ carriles }));
    const cookie = await entrar(s);
    const ok = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: ' Arreglar el pago ', modo: 'ajuste', repo: 'johan/tienda' } });
    expect([ok.statusCode, ok.json()]).toEqual([201, { peticion: { id: 'p-1' }, corrida: { id: 'c-1' } }]);
    expect(pedidos.at(-1)).toEqual({ texto: 'Arreglar el pago', modo: 'ajuste', repo: 'johan/tienda', revisar: false });
    const vacio = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: '  ', modo: 'nuevo' } });
    expect(vacio.statusCode).toBe(400);
    const otro = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'x', modo: 'ajuste', repo: 'johan/otro' } });
    expect([otro.statusCode, otro.json()]).toEqual([400, { error: 'El repositorio johan/otro no está en el seguimiento de la fábrica.' }]);
  });

  it('POST /api/peticiones acepta todos los carriles que se piden desde la oficina, también Corrección', async () => {
    const s = (abierto = montar({ carriles }));
    const cookie = await entrar(s);
    for (const carrilId of ['nueva_funcion', 'ajuste', 'correccion', 'investigar', 'campana']) {
      const r = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'La taza sube al agregar café', modo: 'nuevo', carrilId, repo: 'johan/tienda' } });
      expect([carrilId, r.statusCode]).toEqual([carrilId, 201]);
      expect(pedidos.at(-1)).toMatchObject({ carrilId });
    }
  });

  it('POST /api/peticiones explica qué campo está mal, no siempre el texto', async () => {
    const s = (abierto = montar({ carriles }));
    const cookie = await entrar(s);
    const r = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'Algo', modo: 'nuevo', carrilId: 'no-existe' } });
    expect([r.statusCode, r.json().error]).toEqual([400, 'La oficina no reconoce el carril «no-existe».']);
    const largo = await s.app.inject({ method: 'POST', url: '/api/peticiones', headers: { cookie }, payload: { texto: 'x'.repeat(4001), modo: 'nuevo' } });
    expect(largo.json().error).toBe('Escribe qué necesitas (hasta 4000 caracteres).');
  });

  it('POST /api/peticiones/:id/brief responde, sigue con supuestos o envía el brief revisado', async () => {
    const s = (abierto = montar({ carriles }));
    const cookie = await entrar(s);
    const r = await s.app.inject({ method: 'POST', url: '/api/peticiones/p-1/brief', headers: { cookie }, payload: { accion: 'responder', respuestas: ['Chrome'] } });
    expect([r.statusCode, r.json()]).toEqual([200, { peticion: { id: 'p-1', brief: { estado: 'enviado', accion: 'responder' } } }]);
    expect((await s.app.inject({ method: 'POST', url: '/api/peticiones/p-1/brief', headers: { cookie }, payload: { accion: 'otra' } })).statusCode).toBe(400);
    const vieja = await s.app.inject({ method: 'POST', url: '/api/peticiones/vieja/brief', headers: { cookie }, payload: { accion: 'supuestos' } });
    expect([vieja.statusCode, vieja.json()]).toEqual([409, { error: 'El brief de esta petición ya salió hacia el área.' }]);
  });
});

describe('producción: un solo origen para la web, la API y el WebSocket', () => {
  it('en producción la cookie de sesión lleva Secure (Tailscale da HTTPS)', async () => {
    const s = (abierto = montar({ produccion: true }));
    const r = await s.app.inject({ method: 'POST', url: '/api/login', payload: { contrasena: 'correcta' } });
    expect(r.cookies.find((c) => c.name === 'jt_sesion')).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Strict' });
  });

  it('sirve la web compilada sin sesión, con index.html para las rutas de la interfaz', async () => {
    const s = (abierto = montar({ produccion: true, carpetaWeb: web() }));
    const raiz = await s.app.inject({ method: 'GET', url: '/' });
    expect(raiz.statusCode).toBe(200);
    expect(raiz.headers['content-type']).toContain('text/html');
    expect(raiz.headers['cache-control']).toBe('no-cache');
    expect(raiz.body).toContain('Oficina Factory');
    const js = await s.app.inject({ method: 'GET', url: '/assets/app-abc123.js' });
    expect(js.statusCode).toBe(200);
    expect(js.headers['cache-control']).toContain('immutable');
    const ruta = await s.app.inject({ method: 'GET', url: '/oficina/desarrollo', headers: { accept: 'text/html' } });
    expect(ruta.statusCode).toBe(200);
    expect(ruta.body).toContain('Oficina Factory');
    expect((await s.app.inject({ method: 'GET', url: '/assets/no-existe.js' })).statusCode).toBe(404);
    // La API sigue cerrada.
    expect((await s.app.inject({ method: 'GET', url: '/api/estado' })).statusCode).toBe(401);
  });

  it('sin carpeta de la web (en el PC la sirve Vite) no hay rutas fuera de la API, salvo /salud', async () => {
    const s = (abierto = montar());
    expect((await s.app.inject({ method: 'GET', url: '/' })).statusCode).toBe(404);
  });

  it('confía en X-Forwarded-For solo si la conexión viene de 127.0.0.1 (Tailscale Serve)', async () => {
    const s = (abierto = montar());
    let ip = '';
    s.app.get('/api/prueba-ip', async (req) => { ip = req.ip; return {}; });
    const cookie = await entrar(s);
    await s.app.inject({ method: 'GET', url: '/api/prueba-ip', headers: { cookie, 'x-forwarded-for': '100.101.102.103' }, remoteAddress: '127.0.0.1' });
    expect(ip).toBe('100.101.102.103');
    await s.app.inject({ method: 'GET', url: '/api/prueba-ip', headers: { cookie, 'x-forwarded-for': '100.101.102.103' }, remoteAddress: '203.0.113.9' });
    expect(ip).toBe('203.0.113.9');
  });
});

describe('GET /salud', () => {
  it('responde 200 con la versión y el estado de la base, sin sesión ni datos sensibles', async () => {
    const s = (abierto = montar());
    const r = await s.app.inject({ method: 'GET', url: '/salud' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ estado: 'ok', version: '0.10.0', base: 'ok' });
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('responde 503 si la base no contesta', async () => {
    const s = (abierto = montar({ salud: () => ({ estado: 'error', version: '0.10.0', base: 'error' }) }));
    const r = await s.app.inject({ method: 'GET', url: '/salud' });
    expect(r.statusCode).toBe(503);
    expect(r.json()).toEqual({ estado: 'error', version: '0.10.0', base: 'error' });
  });
});

describe('POST /api/webhooks/github en el puerto principal', () => {
  const SECRETO = 'secreto-del-webhook';
  const cuerpo = JSON.stringify({
    repository: { full_name: 'johan/prueba' },
    pull_request: {
      number: 7, title: 'Prueba', html_url: 'https://github.com/johan/prueba/pull/7', head: { ref: 'f', sha: 'a1' },
      draft: false, state: 'open', merged: false, created_at: '2026-10-20T14:00:00Z', merged_at: null, closed_at: null,
    },
  });
  const firma = (secreto: string) => 'sha256=' + createHmac('sha256', secreto).update(cuerpo).digest('hex');
  const enviar = (s: ReturnType<typeof montar>, headers: Record<string, string> = {}) => s.app.inject({
    method: 'POST', url: '/api/webhooks/github', payload: cuerpo,
    headers: { 'content-type': 'application/json', 'x-github-event': 'pull_request', ...headers },
  });

  it('no pide sesión: con firma válida y sin cookie entrega el evento', async () => {
    const s = (abierto = montar({ secretoWebhook: SECRETO }));
    const r = await enviar(s, { 'x-hub-signature-256': firma(SECRETO) });
    expect(r.statusCode).toBe(200);
    expect(s.eventos).toHaveLength(1);
  });

  it('lo que lo protege es la firma: sin ella o con otra, 401 «Firma inválida» (no «Inicia sesión»)', async () => {
    const s = (abierto = montar({ secretoWebhook: SECRETO }));
    for (const headers of [{}, { 'x-hub-signature-256': firma('otro-secreto') }] as Record<string, string>[]) {
      const r = await enviar(s, headers);
      expect(r.statusCode).toBe(401);
      expect(r.json()).toEqual({ error: 'Firma inválida.' });
    }
    expect(s.eventos).toEqual([]);
  });

  it('sin GITHUB_WEBHOOK_SECRET responde 503 (webhook desactivado), también sin sesión', async () => {
    const s = (abierto = montar());
    const r = await enviar(s, { 'x-hub-signature-256': firma('') });
    expect(r.statusCode).toBe(503);
    expect(r.json().error).toContain('El webhook está desactivado');
  });

  it('el resto de /api sí pide sesión, aunque traiga una firma válida', async () => {
    const s = (abierto = montar({ secretoWebhook: SECRETO }));
    const r = await s.app.inject({ method: 'GET', url: '/api/estado', headers: { 'x-hub-signature-256': firma(SECRETO) } });
    expect(r.statusCode).toBe(401);
    expect(r.json()).toEqual({ error: 'Inicia sesión.' });
  });
});

describe('rutas de la pantalla de Proyectos', () => {
  const pedidos: unknown[] = [];
  const proyectos: RutasProyectos = {
    listar: async () => ({ proyectos: [{ id: 'p:johan/tienda', tipo: 'proyecto', repo: 'johan/tienda', enCarpeta: true, modoEjemplo: true }], vista: { estado: 'apagada' } }),
    traer: async (repo) => {
      if (repo !== 'johan/tienda') throw new ErrorProyectos(`El repositorio ${repo} no está en el seguimiento de la fábrica.`);
      return { id: 'p:johan/tienda', tipo: 'proyecto', repo, enCarpeta: true, modoEjemplo: false };
    },
    abrir: async (id) => {
      pedidos.push(id);
      if (id === 'c:c-99') throw new ErrorProyectos('El proyecto c:c-99 no está en la lista.', 404);
      return { estado: 'arrancando', proyectoId: id };
    },
    cerrar: async () => ({ estado: 'apagada' }),
  };

  it('piden la sesión', async () => {
    const s = (abierto = montar({ proyectos }));
    for (const [method, url] of [['GET', '/api/proyectos'], ['POST', '/api/proyectos/traer'], ['POST', '/api/vista-previa'], ['DELETE', '/api/vista-previa']] as const) {
      expect((await s.app.inject({ method, url })).statusCode).toBe(401);
    }
  });

  it('listan, traen de GitHub, abren y cierran la vista previa', async () => {
    const s = (abierto = montar({ proyectos }));
    const cookie = await entrar(s);
    const lista = await s.app.inject({ method: 'GET', url: '/api/proyectos', headers: { cookie } });
    expect(lista.json()).toMatchObject({ proyectos: [{ id: 'p:johan/tienda' }], vista: { estado: 'apagada' } });
    const traido = await s.app.inject({ method: 'POST', url: '/api/proyectos/traer', headers: { cookie }, payload: { repo: 'johan/tienda' } });
    expect(traido.json()).toMatchObject({ proyecto: { id: 'p:johan/tienda', enCarpeta: true } });
    const ajeno = await s.app.inject({ method: 'POST', url: '/api/proyectos/traer', headers: { cookie }, payload: { repo: 'johan/otro' } });
    expect([ajeno.statusCode, ajeno.json().error]).toEqual([400, 'El repositorio johan/otro no está en el seguimiento de la fábrica.']);
    const abrir = await s.app.inject({ method: 'POST', url: '/api/vista-previa', headers: { cookie }, payload: { id: 'p:johan/tienda' } });
    expect(abrir.json()).toEqual({ vista: { estado: 'arrancando', proyectoId: 'p:johan/tienda' } });
    const otro = await s.app.inject({ method: 'POST', url: '/api/vista-previa', headers: { cookie }, payload: { id: 'c:c-99' } });
    expect(otro.statusCode).toBe(404);
    const malo = await s.app.inject({ method: 'POST', url: '/api/vista-previa', headers: { cookie }, payload: { id: '../../etc' } });
    expect(malo.statusCode).toBe(400);
    const cerrar = await s.app.inject({ method: 'DELETE', url: '/api/vista-previa', headers: { cookie } });
    expect(cerrar.json()).toEqual({ vista: { estado: 'apagada' } });
    expect(pedidos).toEqual(['p:johan/tienda', 'c:c-99']);
  });
});

describe('rutas de Auditoría', () => {
  const pedidos: unknown[] = [];
  const auditoria: RutasAuditoria = {
    iniciar: () => { pedidos.push('revisar'); return 'iniciada'; },
    corregirHallazgo: (id) => {
      pedidos.push(['corregir', id]);
      if (id === 'h-9') throw new Error('El hallazgo ya se decidió.');
      return { corrida: { id: 'c-4' } };
    },
    descartarHallazgo: (id, motivo) => { pedidos.push(['descartar', id, motivo]); },
  };

  it('piden la sesión', async () => {
    const s = (abierto = montar({ auditoria }));
    for (const url of ['/api/auditoria/revisar', '/api/hallazgos/h-1']) {
      expect((await s.app.inject({ method: 'POST', url })).statusCode).toBe(401);
    }
  });

  it('Revisar ahora responde enseguida; un hallazgo se corrige o se descarta con su motivo', async () => {
    const s = (abierto = montar({ auditoria }));
    const cookie = await entrar(s);
    expect((await s.app.inject({ method: 'POST', url: '/api/auditoria/revisar', headers: { cookie } })).json()).toEqual({ estado: 'iniciada' });
    const corregir = await s.app.inject({ method: 'POST', url: '/api/hallazgos/h-1', headers: { cookie }, payload: { accion: 'corregir' } });
    expect(corregir.json()).toEqual({ ok: true, corridaId: 'c-4' });
    const descartar = await s.app.inject({ method: 'POST', url: '/api/hallazgos/h-2', headers: { cookie }, payload: { accion: 'descartar', motivo: 'No aplica.' } });
    expect(descartar.json()).toEqual({ ok: true });
    const ya = await s.app.inject({ method: 'POST', url: '/api/hallazgos/h-9', headers: { cookie }, payload: { accion: 'corregir' } });
    expect([ya.statusCode, ya.json().error]).toEqual([409, 'El hallazgo ya se decidió.']);
    const malo = await s.app.inject({ method: 'POST', url: '/api/hallazgos/h-1', headers: { cookie }, payload: { accion: 'borrar' } });
    expect(malo.statusCode).toBe(400);
    expect(pedidos).toEqual(['revisar', ['corregir', 'h-1'], ['descartar', 'h-2', 'No aplica.'], ['corregir', 'h-9']]);
  });
});

describe('rutas de los avisos al celular', () => {
  const suscritos: unknown[] = [];
  const quitados: string[] = [];
  const avisos: RutasAvisos = {
    clavePublica: () => 'BClave',
    suscribir: (s) => { suscritos.push(s); },
    quitar: (e) => { quitados.push(e); },
  };
  const valida = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'p', auth: 'a' } };

  it('piden la sesión', async () => {
    const s = (abierto = montar({ avisos }));
    for (const [method, url] of [['GET', '/api/avisos/clave'], ['POST', '/api/avisos/suscripcion'], ['DELETE', '/api/avisos/suscripcion']] as const) {
      expect((await s.app.inject({ method, url })).statusCode).toBe(401);
    }
  });

  it('dan la clave, suscriben y quitan; rechazan un endpoint que no es https', async () => {
    const s = (abierto = montar({ avisos }));
    const cookie = await entrar(s);
    expect((await s.app.inject({ method: 'GET', url: '/api/avisos/clave', headers: { cookie } })).json()).toEqual({ clave: 'BClave' });
    const ok = await s.app.inject({ method: 'POST', url: '/api/avisos/suscripcion', headers: { cookie }, payload: valida });
    expect(ok.statusCode).toBe(204);
    expect(suscritos).toEqual([valida]);
    const http = await s.app.inject({ method: 'POST', url: '/api/avisos/suscripcion', headers: { cookie }, payload: { ...valida, endpoint: 'http://web.push.apple.com/abc' } });
    expect(http.statusCode).toBe(400);
    const largo = await s.app.inject({ method: 'POST', url: '/api/avisos/suscripcion', headers: { cookie }, payload: { ...valida, endpoint: 'https://a.b/' + 'x'.repeat(1100) } });
    expect(largo.statusCode).toBe(400);
    const quitar = await s.app.inject({ method: 'DELETE', url: '/api/avisos/suscripcion', headers: { cookie }, payload: { endpoint: valida.endpoint } });
    expect(quitar.statusCode).toBe(204);
    expect(quitados).toEqual([valida.endpoint]);
  });
});

describe('archivos de la app del celular', () => {
  it('sw.js, el manifiesto y los íconos se entregan sin sesión, con su tipo, y sw.js sin caché', async () => {
    const dir = web();
    writeFileSync(join(dir, 'sw.js'), "self.addEventListener('push', () => {});");
    writeFileSync(join(dir, 'manifest.webmanifest'), '{"name":"JT Factory"}');
    const s = (abierto = montar({ carpetaWeb: dir }));
    const sw = await s.app.inject({ method: 'GET', url: '/sw.js' });
    expect(sw.statusCode).toBe(200);
    expect(sw.headers['content-type']).toMatch(/javascript/);
    expect(String(sw.headers['cache-control'])).toMatch(/no-cache|no-store|max-age=0/);
    const m = await s.app.inject({ method: 'GET', url: '/manifest.webmanifest' });
    expect([m.statusCode, m.body]).toEqual([200, '{"name":"JT Factory"}']);
  });
});
