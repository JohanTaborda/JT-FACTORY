// Rutas de los personajes con IA: chat y junta con streaming (SSE), opinión formal, cerrar la
// conversación, terminar la junta (su resumen sigue en segundo plano), el historial de juntas y
// verificar la conexión con Claude. Todas exigen la sesión (lo revisa el servidor).
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Conversacion, Decision } from '@jt/shared';
import { esquemaConvocarJunta, esquemaMensajeChat, esquemaMensajeJunta, esquemaPedirOpinion, type EstadoServidor, type Junta, type JuntaEnHistorial, type Mensaje, type OpinionFormal } from '@jt/shared';
import { ErrorAsistente, type OpcionesMensajeJunta } from '../../../application/ia/asistente';
import { ErrorAccesoIA } from '../../../ports/modelo-ia';

export interface RutasIA {
  conversar(personajeId: string, texto: string, alFragmento?: (t: string) => void): Promise<Mensaje>;
  cerrar(personajeId: string): Promise<{ memorias: number }>;
  opinion(personajeId: string, idea?: string, decisionId?: string): Promise<OpinionFormal>;
  convocar(participantes: string[], tema?: string): Junta;
  mensajeJunta(id: string, texto: string, alFragmento?: (autorId: string, t: string, paraId?: string) => void, opciones?: OpcionesMensajeJunta): Promise<Junta>;
  terminarJunta(id: string): { junta: Junta; resumen: Promise<Junta> };
  generarResumen(id: string): { junta: Junta; resumen: Promise<Junta> };
  eliminarJunta(id: string): { memorias: number };
  conversacion(id: string): Conversacion;
  corregirSupuesto(decisionId: string, indice: number, texto: string): Decision;
  revisarConCorreccion(decisionId: string, indice: number): Promise<Decision>;
  historialJuntas(): JuntaEnHistorial[];
  junta(id: string): Junta;
  verificarClaude(): Promise<EstadoServidor>;
}

/** Código y texto para Johan a partir de un error de la IA. */
export function errorParaJohan(e: unknown): { status: number; mensaje: string } {
  if (e instanceof ErrorAsistente) return { status: e.status, mensaje: e.message };
  if (e instanceof ErrorAccesoIA) return { status: 503, mensaje: `${e.message} Revisa la alerta en la bandeja.` };
  return { status: 502, mensaje: `Claude no respondió: ${e instanceof Error ? e.message : String(e)}` };
}

/** Respuesta por partes (Server-Sent Events): un evento JSON por línea `data:`. */
function abrirSse(reply: FastifyReply) {
  reply.hijack();
  reply.raw.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });
  return {
    enviar: (evento: Record<string, unknown>) => { reply.raw.write(`data: ${JSON.stringify(evento)}\n\n`); },
    cerrar: () => reply.raw.end(),
  };
}

export function registrarRutasIA(api: FastifyInstance, ia: RutasIA, avisar: (m: string) => void = () => {}) {
  api.post<{ Params: { id: string } }>('/api/chat/:id', async (req, reply) => {
    const cuerpo = esquemaMensajeChat.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'Escribe un mensaje.' });
    const sse = abrirSse(reply);
    try {
      const mensaje = await ia.conversar(req.params.id, cuerpo.data.texto, (texto) => sse.enviar({ tipo: 'fragmento', texto }));
      sse.enviar({ tipo: 'fin', mensaje });
    } catch (e) {
      const { mensaje } = errorParaJohan(e);
      avisar(`Chat con ${req.params.id}: ${mensaje}`);
      sse.enviar({ tipo: 'error', mensaje });
    }
    sse.cerrar();
  });

  api.post<{ Params: { id: string } }>('/api/chat/:id/opinion', async (req, reply) => {
    const cuerpo = esquemaPedirOpinion.safeParse(req.body ?? {});
    if (!cuerpo.success) return reply.code(400).send({ error: 'La idea es demasiado larga.' });
    try {
      return { opinion: await ia.opinion(req.params.id, cuerpo.data.idea, cuerpo.data.decisionId) };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  api.post<{ Params: { id: string } }>('/api/chat/:id/cerrar', async (req, reply) => {
    try {
      return await ia.cerrar(req.params.id);
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  api.post('/api/juntas', async (req, reply) => {
    const cuerpo = esquemaConvocarJunta.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'Elige entre 1 y 9 participantes.' });
    try {
      return { junta: ia.convocar(cuerpo.data.participantes, cuerpo.data.tema) };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  api.post<{ Params: { id: string } }>('/api/juntas/:id/mensajes', async (req, reply) => {
    const cuerpo = esquemaMensajeJunta.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'Escribe un mensaje.' });
    const sse = abrirSse(reply);
    // Un turno es de alguien y, en una aclaración, para alguien ("Luisa → Mariana").
    let turno = '';
    try {
      await ia.mensajeJunta(req.params.id, cuerpo.data.texto, (autorId, texto, paraId) => {
        const destino = paraId ? { paraId } : {};
        if (`${autorId}>${paraId ?? ''}` !== turno) { turno = `${autorId}>${paraId ?? ''}`; sse.enviar({ tipo: 'turno', autorId, ...destino }); }
        sse.enviar({ tipo: 'fragmento', autorId, ...destino, texto });
      }, {
        aclaraciones: cuerpo.data.aclaraciones,
        ...(cuerpo.data.respondeA !== undefined ? { respondeA: cuerpo.data.respondeA } : {}),
        alRevision: () => sse.enviar({ tipo: 'revision' }),
        alPregunta: (mensaje) => { turno = ''; sse.enviar({ tipo: 'pregunta', mensaje }); },
      });
      sse.enviar({ tipo: 'fin' });
    } catch (e) {
      const { mensaje } = errorParaJohan(e);
      avisar(`Junta ${req.params.id}: ${mensaje}`);
      sse.enviar({ tipo: 'error', mensaje });
    }
    sse.cerrar();
  });

  api.post<{ Params: { id: string } }>('/api/juntas/:id/terminar', async (req, reply) => {
    try {
      // El resumen sigue en segundo plano y llega por WebSocket (junta.actualizada).
      return { junta: ia.terminarJunta(req.params.id).junta };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  // Historial de juntas: solo lee lo guardado; no llama a la IA.
  api.get('/api/juntas', async () => ({ juntas: ia.historialJuntas() }));

  api.get<{ Params: { id: string } }>('/api/juntas/:id', async (req, reply) => {
    try {
      return { junta: ia.junta(req.params.id) };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  // Corregir un supuesto en la tarjeta de una junta (sin IA) y "Pedir que revise" (con IA).
  api.post<{ Params: { id: string; indice: string }; Body: { texto?: string } }>('/api/decisiones/:id/supuestos/:indice/corregir', async (req, reply) => {
    try {
      return { decision: ia.corregirSupuesto(req.params.id, Number(req.params.indice), String(req.body?.texto ?? '').slice(0, 500)) };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  api.post<{ Params: { id: string; indice: string } }>('/api/decisiones/:id/supuestos/:indice/revisar', async (req, reply) => {
    try {
      return { decision: await ia.revisarConCorreccion(req.params.id, Number(req.params.indice)) };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  // La conversación de origen de una propuesta (solo lectura, sin IA).
  api.get<{ Params: { id: string } }>('/api/conversaciones/:id', async (req, reply) => {
    try {
      return { conversacion: ia.conversacion(req.params.id) };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  api.delete<{ Params: { id: string } }>('/api/juntas/:id', async (req, reply) => {
    try {
      return ia.eliminarJunta(req.params.id);
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  // "Generar resumen" a mano para una junta sin resumen; el resumen llega por WebSocket.
  api.post<{ Params: { id: string } }>('/api/juntas/:id/resumen', async (req, reply) => {
    try {
      return { junta: ia.generarResumen(req.params.id).junta };
    } catch (e) {
      const { status, mensaje } = errorParaJohan(e);
      return reply.code(status).send({ error: mensaje });
    }
  });

  api.post('/api/servidor/verificar-claude', async () => ({ servidor: await ia.verificarClaude() }));
}
