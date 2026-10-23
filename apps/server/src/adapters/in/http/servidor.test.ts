import { afterEach, describe, expect, it } from 'vitest';
import type { FotoServidor, MensajeMundo } from '@jt/shared';
import type { ResultadoDecision } from '../../../application/despachar-decision';
import { ErrorAsistente } from '../../../application/ia/asistente';
import { TiempoRealWs } from '../../out/ws/tiempo-real';
import type { RutasIA } from './ia';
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
      ia,
    });
    return { ...servidor, resueltas: [], tiempoReal: new TiempoRealWs() } as ReturnType<typeof montar>;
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
