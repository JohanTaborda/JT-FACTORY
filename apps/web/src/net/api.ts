// Acciones de Johan. En modo real cada función hace su llamada HTTP (ver "Endpoints HTTP") y los
// cambios vuelven por WebSocket; las que dependen de una fase posterior no hacen nada (la interfaz
// las muestra deshabilitadas con su fase). En modo Demostración se resuelven en el navegador con
// los datos de ejemplo. Los componentes solo llaman a estas funciones.

import type { AccionDecision, ArchivoAdjunto, Brief, CarrilId, Conversacion, Corrida, Decision, EstadoServidor, EstadoVistaPrevia, Junta, JuntaEnHistorial, Mensaje, OpinionFormal, Peticion, ProyectoLocal } from '@jt/shared';
import { ahora, mencionesDe, msDe, opcionesDecision, turnosDe } from '@jt/shared';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { useVisual } from '@/store/visual';
import { frasesJuntaMock, opinionesMock, respuestasMock } from '@/mock/chat';
import { armarBriefEjemplo } from '@/mock/brief';
import { corridasGuiadas, liberarEspera } from '@/mock/guion';
import { AREA_CARRIL, carrilPorId, nombrePaso, numeroCorrida, rutaDe, sugerirCarril } from '@/carriles';
import { conectar, desconectar, emitir } from './fuente';
import { juntaEnVivo } from './juntaEnVivo';
import { DEMOSTRACION, faseDe } from './modo';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const s = () => useMundo.getState();
const nota = (areaId: Decision['areaOrigenId'], texto: string, etiqueta?: 'IMPORTANTE' | 'DECISIÓN') =>
  emitir({ tipo: 'notificacion', areaId, texto, etiqueta });

/** Nunca corren más de 2 corridas a la vez: las demás esperan en cola. */
const MAX_EN_CURSO = 2;
const estadoAlSeguir = (): Corrida['estado'] =>
  s().corridas.filter((c) => c.estado === 'en_curso').length < MAX_EN_CURSO ? 'en_curso' : 'en_cola';
const actualizarCorrida = (c: Corrida, cambios: Partial<Corrida>) => emitir({ tipo: 'corrida.actualizada', corrida: { ...c, ...cambios } });
const siguienteCorrida = () => `c-${Math.max(0, ...s().corridas.map((c) => Number(c.id.slice(2)) || 0)) + 1}`;
const tituloDe = (c: Corrida) => s().peticiones.find((p) => p.id === c.peticionId)?.texto
  ?? s().hallazgos.find((h) => h.id === c.hallazgoId)?.titulo ?? numeroCorrida(c.id);
/** Índice en la ruta del primer paso cuyo id termina en alguno de los sufijos. */
const indiceDe = (c: Corrida, ...sufijos: string[]) =>
  Math.max(0, rutaDe(c, s().peticiones).findIndex((p) => sufijos.some((x) => p.id.endsWith('-' + x))));

// ---------------------------------------------------------------------------------------
// Sesión (POST /api/login y /api/logout)
// ---------------------------------------------------------------------------------------

/** Inicia sesión con la contraseña. Devuelve el error para mostrarlo, o null si entró. */
export async function iniciarSesion(contrasena: string): Promise<string | null> {
  try {
    const r = await fetch('/api/login', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contrasena }),
    });
    if (!r.ok) return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'No se pudo iniciar sesión.';
  } catch {
    return 'El servidor no responde. ¿Está corriendo?';
  }
  await conectar();
  return null;
}

export async function cerrarSesion() {
  desconectar();
  await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  s().setSesion('requerida');
  s().setConexion('sin_conexion');
}

// ---------------------------------------------------------------------------------------
// Bandeja de decisiones (POST /api/decisiones/:id)
// ---------------------------------------------------------------------------------------

/**
 * Ejecuta la opción elegida. En modo real la ejecuta el servidor y el cambio vuelve por
 * WebSocket; devuelve el motivo si no se pudo (por ejemplo, una acción de una fase posterior).
 */
export async function resolverDecision(id: string, opcionId: string, instruccion?: string): Promise<string | null> {
  // Responder las preguntas de Juan (o revisar su brief) abre el brief de la petición: la tarjeta
  // se resuelve cuando Johan lo envía desde ahí.
  const d = s().decisiones.find((x) => x.id === id);
  const accion = d ? opcionesDecision(d).find((o) => o.id === opcionId)?.accion : undefined;
  // "Pedir a la oficina" abre Pedirle algo con el texto de la propuesta; al enviar la petición, el
  // formulario vuelve aquí con su id y la propuesta se cierra.
  if (d && accion === 'crear_peticion' && !instruccion) {
    const item = opcionId.startsWith('item:') ? d.items?.find((i) => i.id === opcionId.split(':')[1]) : undefined;
    const autorId = item ? item.autores[0] : d.propuesta?.autorId;
    useUi.getState().pedirDesdePropuesta({
      decisionId: id, opcionId, texto: item?.texto ?? d.propuesta?.texto ?? d.titulo,
      ...(autorId ? { autor: s().personajes[autorId]?.nombre ?? autorId } : {}),
    });
    return null;
  }
  if (d && accion === 'responder_brief') {
    const peticionId = s().corridas.find((c) => c.id === d.corridaId)?.peticionId;
    if (!peticionId) return 'No se encontró la petición de esta tarjeta.';
    useUi.getState().abrirBrief(peticionId);
    return null;
  }
  if (DEMOSTRACION) {
    resolverDecisionEjemplo(id, opcionId, instruccion);
    return null;
  }
  try {
    const r = await fetch(`/api/decisiones/${encodeURIComponent(id)}`, {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ opcionId, instruccion }),
    });
    if (r.status === 401) { s().setSesion('requerida'); return 'Tu sesión venció.'; }
    if (!r.ok) return ((await r.json().catch(() => null)) as { mensaje?: string; error?: string } | null)?.mensaje ?? 'No se pudo ejecutar la acción.';
    return null;
  } catch {
    return 'El servidor no responde.';
  }
}

/**
 * Ejecuta la acción de la opción elegida: la corrida sigue, vuelve a un paso, se cancela o
 * nace una corrida de Corrección. `instruccion` es el texto de "Dar otra instrucción".
 */
function resolverDecisionEjemplo(id: string, opcionId: string, instruccion?: string) {
  const d = s().decisiones.find((x) => x.id === id);
  const o = d ? opcionesDecision(d).find((x) => x.id === opcionId) : undefined;
  if (!d || !o || d.estado !== 'pendiente') return;
  // Una propuesta de la junta, una por una: la tarjeta sigue mientras queden otras o preguntas.
  const item = opcionId.startsWith('item:') ? d.items?.find((i) => i.id === opcionId.split(':')[1]) : undefined;
  if (item) {
    const estado = o.accion === 'aprobar_propuesta' ? 'aprobada' as const : o.accion === 'rechazar_propuesta' ? 'rechazada' as const : 'peticion' as const;
    const items = d.items!.map((i) => (i.id === item.id ? { ...i, estado, ...(estado === 'rechazada' && instruccion ? { motivo: instruccion } : {}), ...(estado === 'peticion' ? { peticionId: instruccion } : {}) } : i));
    if (items.some((i) => i.estado === 'pendiente') || d.preguntas?.length) emitir({ tipo: 'decision.actualizada', decision: { ...d, items } });
    else emitir({ tipo: 'decision.resuelta', id, eleccion: opcionId, accion: o.accion, estado: 'resuelta', resultado: 'Johan resolvió todas las propuestas.', resueltaEn: ahora() });
    return;
  }
  const corrida = d.corridaId ? s().corridas.find((c) => c.id === d.corridaId) : undefined;
  const peticion = corrida?.peticionId ? s().peticiones.find((p) => p.id === corrida.peticionId) : undefined;

  // Responder abre el brief; la decisión se resuelve al enviar las respuestas.
  if (o.accion === 'responder_brief') {
    if (peticion) useUi.getState().abrirBrief(peticion.id);
    return;
  }
  emitir({ tipo: 'decision.resuelta', id, eleccion: opcionId, accion: o.accion, ...efectoEjemplo(d, o.accion, instruccion), resueltaEn: ahora() });
  liberarEspera(id, emitir);
  // Las corridas del guion siguen su propio recorrido con la decisión tomada.
  if (corrida && corridasGuiadas.has(corrida.id)) return;

  switch (o.accion) {
    case 'abrir_correccion': if (d.hallazgoId) abrirCorreccion(d.hallazgoId); break;
    case 'descartar_hallazgo': if (d.hallazgoId) descartarHallazgo(d.hallazgoId); break;
    case 'seguir_con_supuestos': if (peticion) enviarBrief(peticion, {}); break;
    case 'aprobar_paso': if (corrida) aprobarPaso(d, corrida); break;
    case 'pedir_cambios': if (corrida) pedirCambios(d, corrida, instruccion); break;
    case 'cancelar_corrida': if (corrida) cancelarCorrida(corrida); break;
    case 'archivar':
    case 'atender':
    case 'crear_peticion':
    case 'aprobar_propuesta':
    case 'rechazar_propuesta':
    case 'mandar_a_calidad':
    case 'autorizar_excepcion':
      break;
  }
}

/** Cómo queda una decisión de ejemplo y qué pasó, para el Historial (como lo dice el servidor). */
function efectoEjemplo(d: Decision, accion: AccionDecision, instruccion?: string): { estado: 'resuelta' | 'archivada'; resultado: string } {
  if (accion === 'archivar') return { estado: 'archivada', resultado: 'Archivada por Johan.' };
  const texto: Record<AccionDecision, string> = {
    aprobar_paso: d.tipo === 'revisar_pr' ? 'PR fusionado.' : 'Paso aprobado: la corrida sigue.',
    pedir_cambios: 'Cambios pedidos: la corrida vuelve a un paso anterior.',
    cancelar_corrida: 'Corrida cancelada.',
    abrir_correccion: 'Corrección abierta.',
    descartar_hallazgo: 'Hallazgo descartado.',
    responder_brief: 'Preguntas respondidas: el brief sale hacia el área.',
    seguir_con_supuestos: 'El brief sale con los supuestos de Juan.',
    crear_peticion: `Pasó a la petición ${instruccion ?? ''}.`,
    aprobar_propuesta: 'Johan aprobó la propuesta.',
    rechazar_propuesta: `Johan rechazó la propuesta.${instruccion ? ` Motivo: ${instruccion}` : ''}`,
    atender: 'Atendida por Johan.',
    archivar: 'Archivada por Johan.',
    mandar_a_calidad: 'Calidad revisa dónde está el error y manda la corrida al responsable.',
    autorizar_excepcion: 'Johan autorizó la excepción: el paso sigue con ella.',
  };
  return { estado: 'resuelta', resultado: texto[accion] };
}

function aprobarPaso(d: Decision, c: Corrida) {
  const num = numeroCorrida(c.id);
  if (d.tipo === 'revisar_pr' || d.tipo === 'alerta') {
    // En la Etapa B el PR se fusiona en GitHub y el webhook cierra la tarjeta.
    const pr = s().prs.find((p) => p.corridaId === c.id && p.estado === 'abierto');
    if (pr) emitir({ tipo: 'pr.actualizado', pr: { ...pr, estado: 'fusionado', fusionado: ahora() } });
    actualizarCorrida(c, { estado: 'terminada', pasoActual: rutaDe(c, s().peticiones).length - 1, fin: ahora() });
  } else if (d.tipo === 'aprobar_campana') {
    actualizarCorrida(c, { estado: 'terminada', fin: ahora() });
  } else {
    const estado = estadoAlSeguir();
    const siguiente = rutaDe(c, s().peticiones)[c.pasoActual + 1];
    actualizarCorrida(c, { pasoActual: c.pasoActual + 1, estado });
    const area = s().areas.find((a) => a.id === siguiente?.areaId)?.nombre ?? 'el área siguiente';
    nota(siguiente?.areaId ?? d.areaOrigenId, `Corrida ${num} pasa a ${area}: aprobada, sigue con ${siguiente ? nombrePaso(siguiente.id) : 'el siguiente paso'}${estado === 'en_cola' ? ' (en cola)' : ''}.`);
  }
}

function pedirCambios(d: Decision, c: Corrida, instruccion?: string) {
  const num = numeroCorrida(c.id);
  const estado = estadoAlSeguir();
  const cola = estado === 'en_cola' ? ' Queda en cola.' : '';
  if (d.tipo === 'revisar_pr') {
    const pr = s().prs.find((p) => p.corridaId === c.id && p.estado === 'abierto');
    if (pr) emitir({ tipo: 'pr.actualizado', pr: { ...pr, estado: 'cambios' } });
    actualizarCorrida(c, { pasoActual: indiceDe(c, 'impl', 'backend', 'fix'), estado });
    nota('desarrollo', `Corrida ${num} vuelve a Desarrollo: cambios pedidos en el PR #${pr?.numero ?? ''}.${cola}`);
  } else if (d.tipo === 'aprobar_campana') {
    actualizarCorrida(c, { pasoActual: indiceDe(c, 'propuesta'), estado });
    nota('revops', `Corrida ${num} vuelve a RevOps: cambios pedidos en la campaña «${tituloDe(c)}».${cola}`);
  } else if (d.tipo === 'reintentos_agotados') {
    // La corrida reintenta el mismo paso con la instrucción nueva: no cambia de área, no es un hito.
    // En la Etapa B la instrucción viaja en POST /api/decisiones/:id.
    void instruccion;
    actualizarCorrida(c, { intentosPaso: 0, estado });
  } else {
    actualizarCorrida(c, { pasoActual: indiceDe(c, 'spec'), estado });
    nota('producto', `Corrida ${num} vuelve a Producto y Diseño: cambios pedidos en la spec.${cola}`);
  }
}

function cancelarCorrida(c: Corrida) {
  for (const pr of s().prs.filter((p) => p.corridaId === c.id && (p.estado === 'abierto' || p.estado === 'cambios'))) {
    emitir({ tipo: 'pr.actualizado', pr: { ...pr, estado: 'cerrado' } });
  }
  actualizarCorrida(c, { estado: 'cancelada', fin: ahora() });
}

// ---------------------------------------------------------------------------------------
// Chat con coordinadores y especialistas (POST /api/chat/:coordinadorId)
// ---------------------------------------------------------------------------------------

/** POST con cuerpo JSON y sesión; devuelve el error para mostrarlo, o null. */
async function enviarJson<T>(url: string, cuerpo?: unknown): Promise<{ ok: true; datos: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(url, {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo ?? {}),
    });
    if (r.status === 401) { s().setSesion('requerida'); return { ok: false, error: 'Tu sesión venció.' }; }
    const datos = await r.json().catch(() => null);
    if (!r.ok) return { ok: false, error: (datos as { error?: string } | null)?.error ?? 'No se pudo completar.' };
    return { ok: true, datos: datos as T };
  } catch {
    return { ok: false, error: 'El servidor no responde.' };
  }
}

/** GET con la sesión; devuelve los datos o el error para mostrarlo. */
async function leerJson<T>(url: string): Promise<{ ok: true; datos: T } | { ok: false; error: string }> {
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (r.status === 401) { s().setSesion('requerida'); return { ok: false, error: 'Tu sesión venció.' }; }
    const datos = await r.json().catch(() => null);
    if (!r.ok) return { ok: false, error: (datos as { error?: string } | null)?.error ?? 'No se pudo leer.' };
    return { ok: true, datos: datos as T };
  } catch {
    return { ok: false, error: 'El servidor no responde.' };
  }
}

/** Respuesta por partes (SSE): llama a alEvento con cada evento. Devuelve el error, o null. */
async function leerSse(url: string, cuerpo: unknown, alEvento: (e: Record<string, unknown>) => void): Promise<string | null> {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
  } catch {
    return 'El servidor no responde.';
  }
  if (r.status === 401) { s().setSesion('requerida'); return 'Tu sesión venció.'; }
  if (!r.ok || !r.body) return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'No se pudo enviar.';
  const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = '';
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    resto += value;
    let i: number;
    while ((i = resto.indexOf('\n\n')) >= 0) {
      const bloque = resto.slice(0, i).replace(/^data: /, '');
      resto = resto.slice(i + 2);
      try { alEvento(JSON.parse(bloque) as Record<string, unknown>); } catch { /* evento incompleto */ }
    }
  }
  return null;
}

/** En modo real, el personaje responde con streaming; solo él anima mientras habla. */
async function enviarMensajeReal(coordinadorId: string, texto: string) {
  const ui = useUi.getState();
  ui.setAvisoChat(coordinadorId, null);
  s().agregarMensaje(coordinadorId, { rol: 'gerente', autorId: 'johan', texto: texto.trim(), fecha: ahora() });
  s().agregarMensaje(coordinadorId, { rol: 'coordinador', autorId: coordinadorId, texto: '', fecha: ahora() });
  ui.setEscribiendo(coordinadorId, true);
  let parcial = '';
  let error = await leerSse(`/api/chat/${encodeURIComponent(coordinadorId)}`, { texto: texto.trim() }, (e) => {
    if (e.tipo === 'fragmento') { parcial += String(e.texto); s().actualizarUltimoMensaje(coordinadorId, parcial); }
    if (e.tipo === 'fin') s().actualizarUltimoMensaje(coordinadorId, (e.mensaje as Mensaje).texto);
    if (e.tipo === 'error') error = String(e.mensaje);
  });
  if (error) {
    if (!parcial) s().quitarUltimoMensaje(coordinadorId);
    useUi.getState().setAvisoChat(coordinadorId, error);
  }
  useUi.getState().setEscribiendo(coordinadorId, false);
}

/** La respuesta llega por partes (SSE en modo real; en Demostración, de ejemplo). */
export async function enviarMensaje(coordinadorId: string, texto: string) {
  if (faseDe('chat')) return;
  const ui = useUi.getState();
  if (!texto.trim() || ui.escribiendo[coordinadorId]) return;
  if (!DEMOSTRACION) return enviarMensajeReal(coordinadorId, texto);
  s().agregarMensaje(coordinadorId, { rol: 'gerente', autorId: 'johan', texto: texto.trim(), fecha: ahora() });
  ui.setEscribiendo(coordinadorId, true);
  await esperar(900 + Math.random() * 600);
  const opciones = respuestasMock[coordinadorId] ?? ['Entendido. Lo reviso y te cuento.'];
  const previas = s().conversaciones[coordinadorId]?.mensajes.filter((m) => m.rol === 'coordinador').length ?? 0;
  const respuesta = opciones[previas % opciones.length];
  s().agregarMensaje(coordinadorId, { rol: 'coordinador', autorId: coordinadorId, texto: '', fecha: ahora() });
  const palabras = respuesta.split(' ');
  for (let i = 1; i <= palabras.length; i++) {
    s().actualizarUltimoMensaje(coordinadorId, palabras.slice(0, i).join(' '));
    await esperar(45);
  }
  useUi.getState().setEscribiendo(coordinadorId, false);
}

/**
 * POST /api/chat/:coordinadorId/opinion. Evalúa `idea` o, sin ella, lo último que Johan escribió
 * en la conversación. Llega como tarjeta: veredicto, razones, riesgos y recomendación.
 */
export async function pedirOpinion(coordinadorId: string, idea?: string) {
  if (faseDe('opinion')) return;
  const ui = useUi.getState();
  if (ui.escribiendo[coordinadorId]) return;
  ui.setEscribiendo(coordinadorId, true);
  ui.setOpinando(coordinadorId, true);
  const terminar = () => { useUi.getState().setEscribiendo(coordinadorId, false); useUi.getState().setOpinando(coordinadorId, false); };
  if (!DEMOSTRACION) {
    ui.setAvisoChat(coordinadorId, null);
    const r = await enviarJson<{ opinion: OpinionFormal }>(`/api/chat/${encodeURIComponent(coordinadorId)}/opinion`, idea?.trim() ? { idea: idea.trim() } : {});
    if (r.ok) s().agregarOpinion(coordinadorId, r.datos.opinion);
    else useUi.getState().setAvisoChat(coordinadorId, r.error);
    terminar();
    return;
  }
  await esperar(1500);
  s().agregarOpinion(coordinadorId, opinionesMock[coordinadorId] ?? opinionesMock.juan);
  terminar();
}

/**
 * Opinión formal desde una tarjeta de la bandeja: la idea es la tarjeta con su contexto y `matiz` es
 * opcional. La opinión llega en la tarjeta misma (decision.actualizada). Devuelve el error, o null.
 */
export async function pedirOpinionTarjeta(coordinadorId: string, decisionId: string, matiz?: string): Promise<string | null> {
  if (faseDe('opinion')) return null;
  const ui = useUi.getState();
  if (ui.escribiendo[coordinadorId]) return null;
  ui.setEscribiendo(coordinadorId, true);
  let error: string | null = null;
  if (DEMOSTRACION) {
    await esperar(1500);
    const d = s().decisiones.find((x) => x.id === decisionId);
    if (d) emitir({ tipo: 'decision.actualizada', decision: { ...d, opinion: { personajeId: coordinadorId, fecha: ahora(), opinion: opinionesMock[coordinadorId] ?? opinionesMock.juan, ...(matiz?.trim() ? { matiz: matiz.trim() } : {}) } } });
  } else {
    const r = await enviarJson<{ opinion: OpinionFormal }>(`/api/chat/${encodeURIComponent(coordinadorId)}/opinion`, { decisionId, ...(matiz?.trim() ? { idea: matiz.trim() } : {}) });
    if (!r.ok) error = r.error;
  }
  useUi.getState().setEscribiendo(coordinadorId, false);
  return error;
}

/** Corrige un supuesto en la tarjeta de una junta terminada (sin IA). Devuelve el error, o null. */
export async function corregirSupuestoTarjeta(decisionId: string, indice: number, texto: string): Promise<string | null> {
  if (DEMOSTRACION) return 'En la Demostración no hay tarjetas de junta.';
  const r = await enviarJson(`/api/decisiones/${encodeURIComponent(decisionId)}/supuestos/${indice}/corregir`, { texto: texto.trim() });
  return r.ok ? null : r.error;
}

/** "Pedir que revise": quien hizo el supuesto revisa sus propuestas con el dato corregido (con IA). */
export async function revisarSupuestoTarjeta(decisionId: string, indice: number): Promise<string | null> {
  if (DEMOSTRACION) return 'En la Demostración no hay tarjetas de junta.';
  const r = await enviarJson(`/api/decisiones/${encodeURIComponent(decisionId)}/supuestos/${indice}/revisar`);
  return r.ok ? null : r.error;
}

/**
 * POST /api/chat/:coordinadorId/cerrar: la conversación se resume como memoria del personaje y el
 * chat empieza de nuevo la próxima vez (el personaje la recuerda por su memoria).
 */
export async function cerrarConversacion(coordinadorId: string) {
  if (DEMOSTRACION) return;
  const c = s().conversaciones[coordinadorId];
  if (!c?.mensajes.some((m) => m.rol === 'coordinador')) return;
  const r = await enviarJson<{ memorias: number }>(`/api/chat/${encodeURIComponent(coordinadorId)}/cerrar`);
  if (r.ok) s().olvidarConversacion(coordinadorId);
}

// Al salir del chat (volver, cambiar de personaje o Esc), la conversación se cierra en el servidor.
if (!DEMOSTRACION) {
  useUi.subscribe((ahoraUi, antes) => {
    const id = antes.personajeId;
    if (!antes.chatAbierto || !id) return;
    if (!ahoraUi.chatAbierto || ahoraUi.personajeId !== id) void cerrarConversacion(id);
  });
}

/** "Verificar conexión" con Claude (una llamada mínima). Devuelve el error, o null. */
export async function verificarClaude(): Promise<string | null> {
  const r = await enviarJson<{ servidor: EstadoServidor }>('/api/servidor/verificar-claude');
  return r.ok ? null : r.error;
}

// ---------------------------------------------------------------------------------------
// Peticiones y brief de Juan (POST /api/peticiones)
// ---------------------------------------------------------------------------------------

/**
 * Sugerencia rápida de carril cuando Johan no marca ninguno: "Ajustar una aplicación existente"
 * va por Ajuste; "Crear algo nuevo" lee el texto con las palabras de data/sugerencias.json.
 * Es solo una sugerencia: Juan decide el carril al enviar (en la Etapa B, con IA).
 */
export function carrilParaTexto(texto: string, modo: Peticion['modo']): CarrilId {
  if (modo === 'ajuste') return 'ajuste';
  // Un carril en pausa (sus áreas no participan en las corridas) no se sugiere.
  const sugerido = sugerirCarril(texto);
  return carrilPorId[sugerido]?.activo === false ? 'nueva_funcion' : sugerido;
}

export interface PedidoNuevo {
  texto: string;
  carrilId: CarrilId;
  /** Johan eligió el carril con un botón (si no, Juan decide). */
  elegido: boolean;
  modo: Peticion['modo'];
  repo?: string;
  zip?: ArchivoAdjunto;
  archivos: ArchivoAdjunto[];
  /** Con el servidor: el ZIP del proyecto, que se sube antes del pedido. */
  subirZip?: File;
  /** Con el servidor: los archivos de apoyo, que se suben antes del pedido. */
  subir?: File[];
  /** "Revisar brief antes de enviar": el brief queda en revisión para editarlo. */
  revisar: boolean;
}

/** Registra una carpeta del PC como repositorio (POST /api/carpetas-locales): su id "local:<nombre>" o el motivo. */
export async function agregarCarpetaLocal(ruta: string): Promise<{ repo: string } | { error: string }> {
  try {
    const r = await fetch('/api/carpetas-locales', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ruta }),
    });
    if (r.status === 401) { s().setSesion('requerida'); return { error: 'Tu sesión venció.' }; }
    const datos = (await r.json().catch(() => null)) as { carpeta?: { repo: string }; error?: string } | null;
    if (!r.ok || !datos?.carpeta) return { error: datos?.error ?? 'No se pudo registrar la carpeta.' };
    const repos = s().repos;
    if (!repos.includes(datos.carpeta.repo)) useMundo.setState({ repos: [...repos, datos.carpeta.repo] });
    return { repo: datos.carpeta.repo };
  } catch {
    return { error: 'El servidor no responde.' };
  }
}

/** Sube un adjunto (POST /api/adjuntos) o el ZIP (POST /api/zip) en crudo; devuelve su id, o el motivo si no se aceptó. */
async function subirAdjunto(archivo: File, ruta: 'adjuntos' | 'zip' = 'adjuntos'): Promise<{ id: string } | { error: string }> {
  try {
    const r = await fetch(`/api/${ruta}`, {
      method: 'POST', credentials: 'same-origin', body: archivo,
      headers: { 'content-type': 'application/octet-stream', 'x-nombre': encodeURIComponent(archivo.name) },
    });
    if (r.status === 401) { s().setSesion('requerida'); return { error: 'Tu sesión venció.' }; }
    const datos = (await r.json().catch(() => null)) as { adjunto?: { id: string }; zip?: { id: string }; error?: string } | null;
    const subido = datos?.adjunto ?? datos?.zip;
    if (!r.ok || !subido) return { error: datos?.error ?? `No se pudo subir «${archivo.name}».` };
    return { id: subido.id };
  } catch {
    return { error: 'El servidor no responde.' };
  }
}

/**
 * Juan recibe la petición, arma el brief (en la Etapa A, el de ejemplo de Delta) y abre la
 * corrida, que espera a Johan: sus preguntas o la revisión del brief llegan a la bandeja.
 * De los adjuntos y del ZIP solo se guardan nombre, tipo y tamaño: no se sube ningún archivo.
 * Devuelve el id de la petición para mostrar su brief.
 */
export async function enviarPedido(pedido: PedidoNuevo): Promise<{ id: string } | { error: string }> {
  if (!pedido.texto.trim()) return { error: 'Escribe qué necesitas.' };
  if (DEMOSTRACION) {
    const id = enviarPedidoEjemplo(pedido);
    return id ? { id } : { error: 'No se pudo enviar.' };
  }
  // Los adjuntos se suben primero, uno por uno; el pedido los usa por su id.
  const adjuntos: string[] = [];
  for (const archivo of pedido.subir ?? []) {
    const a = await subirAdjunto(archivo);
    if ('error' in a) return a;
    adjuntos.push(a.id);
  }
  // El ZIP del proyecto también se sube antes (hasta 100 MB); el servidor lo revisa entero.
  let zip: string | undefined;
  if (pedido.subirZip) {
    const z = await subirAdjunto(pedido.subirZip, 'zip');
    if ('error' in z) return z;
    zip = z.id;
  }
  // Juan arma el brief en el servidor; la petición, la corrida y la tarjeta llegan por WebSocket.
  const r = await enviarJson<{ peticion: Peticion; corrida: Corrida }>('/api/peticiones', {
    texto: pedido.texto.trim(), modo: pedido.modo, revisar: pedido.revisar,
    ...(pedido.elegido ? { carrilId: pedido.carrilId } : {}), ...(pedido.repo ? { repo: pedido.repo } : {}),
    ...(adjuntos.length ? { adjuntos } : {}), ...(zip ? { zip } : {}),
  });
  if (!r.ok) return { error: r.error };
  emitir({ tipo: 'peticion.actualizada', peticion: r.datos.peticion });
  emitir({ tipo: 'corrida.actualizada', corrida: r.datos.corrida });
  return { id: r.datos.peticion.id };
}

/** Modo Demostración: Juan arma el brief de ejemplo de Delta en el navegador. */
function enviarPedidoEjemplo({ texto, carrilId, modo, repo, zip, archivos, revisar }: PedidoNuevo): string | null {
  const limpio = texto.trim();
  if (!limpio || faseDe('peticiones')) return null;
  const id = `pet-${Date.now().toString(36).slice(-4)}`;
  const brief = armarBriefEjemplo(revisar);
  const areaDestinoId = AREA_CARRIL[carrilId];
  emitir({
    tipo: 'peticion.actualizada',
    peticion: { id, texto: limpio, modo, archivos: zip ? [zip, ...archivos] : archivos, repo, carrilId, brief, areaDestinoId, estado: 'recibida', fecha: ahora() },
  });
  const corridaId = siguienteCorrida();
  emitir({
    tipo: 'corrida.actualizada',
    corrida: { id: corridaId, carrilId, peticionId: id, repo, pasoActual: 0, intentosPaso: 0, estado: 'esperando_aprobacion', tokens: 15_000, inicio: ahora() },
  });
  const area = s().areas.find((a) => a.id === areaDestinoId)!;
  nota('gerencia', `Corrida ${numeroCorrida(corridaId)} iniciada: «${limpio}» (${carrilPorId[carrilId].nombre}, ${area.nombre}). Juan armó el brief.`);
  const enRevision = brief.estado === 'en_revision';
  emitir({
    tipo: 'decision.nueva',
    decision: {
      id: `d-brief-${id}`, tipo: 'preguntas_brief', areaOrigenId: 'gerencia', corridaId, prioridad: 'media', estado: 'pendiente', creada: ahora(),
      titulo: enRevision ? `Revisa el brief de Juan: «${limpio}»` : `Juan tiene ${brief.preguntas.length} preguntas sobre «${limpio}»`,
      contexto: enRevision
        ? `Pediste revisar el brief antes de enviarlo. La corrida ${numeroCorrida(corridaId)} espera.`
        : `La corrida ${numeroCorrida(corridaId)} espera tus respuestas antes del segundo paso.`,
      opciones: enRevision
        ? [{ id: 'responder', texto: 'Revisar brief', accion: 'responder_brief' }]
        : [{ id: 'responder', texto: 'Responder', accion: 'responder_brief' }, { id: 'supuestos', texto: 'Seguir con supuestos', accion: 'seguir_con_supuestos' }],
    },
  });
  return id;
}

/** Decisión pendiente de la bandeja que espera el brief de una petición. */
const decisionDelBrief = (peticionId: string) => s().decisiones.find((d) => d.estado === 'pendiente' && d.tipo === 'preguntas_brief'
  && s().corridas.find((c) => c.id === d.corridaId)?.peticionId === peticionId);

/** El brief sale: la corrida pasa al segundo paso (o a la cola si ya corren 2). */
function enviarBrief(p: Peticion, cambios: Partial<Brief>) {
  if (!p.brief) return;
  const brief: Brief = { ...p.brief, ...cambios, estado: 'enviado' };
  emitir({ tipo: 'peticion.actualizada', peticion: { ...p, brief, estado: 'en_curso' } });
  const c = s().corridas.find((x) => x.peticionId === p.id);
  if (!c) return;
  const estado = estadoAlSeguir();
  actualizarCorrida(c, { pasoActual: 1, estado });
  const siguiente = rutaDe(c, s().peticiones)[1];
  const area = s().areas.find((a) => a.id === siguiente?.areaId)?.nombre ?? 'el área siguiente';
  nota(siguiente?.areaId ?? 'gerencia', `Corrida ${numeroCorrida(c.id)} pasa a ${area} (${siguiente ? nombrePaso(siguiente.id) : 'siguiente paso'})${estado === 'en_cola' ? ', en cola' : ''}: Juan envió el brief v${brief.version}.`);
}

/** Cierra la tarjeta del brief en la bandeja con la opción elegida. */
function cerrarDecisionDelBrief(peticionId: string, accion: 'responder_brief' | 'seguir_con_supuestos') {
  const d = decisionDelBrief(peticionId);
  const o = d?.opciones.find((x) => x.accion === accion);
  if (!d || !o) return;
  emitir({ tipo: 'decision.resuelta', id: d.id, eleccion: o.id, accion, ...efectoEjemplo(d, accion), resueltaEn: ahora() });
  liberarEspera(d.id, emitir);
}

/** Acción del brief en el servidor (POST /api/peticiones/:id/brief); el cambio vuelve por WebSocket. */
async function accionBriefReal(id: string, cuerpo: Record<string, unknown>): Promise<string | null> {
  const r = await enviarJson<{ peticion: Peticion }>(`/api/peticiones/${encodeURIComponent(id)}/brief`, cuerpo);
  if (!r.ok) return r.error;
  emitir({ tipo: 'peticion.actualizada', peticion: r.datos.peticion });
  return null;
}

/** Johan responde las preguntas de Juan: el brief sube de versión y sale hacia el área. */
export async function responderPreguntas(id: string, respuestas: string[], opcionales?: string[]): Promise<string | null> {
  if (!DEMOSTRACION) return accionBriefReal(id, { accion: 'responder', respuestas: respuestas.map((r) => r.trim()), ...(opcionales ? { opcionales } : {}) });
  const p = s().peticiones.find((x) => x.id === id);
  if (!p?.brief) return null;
  cerrarDecisionDelBrief(id, 'responder_brief');
  enviarBrief(p, { respuestas, version: p.brief.version + 1 });
  return null;
}

/** "Seguir con los supuestos": el brief sale tal como está. */
export async function seguirConSupuestos(id: string, opcionales?: string[]): Promise<string | null> {
  if (!DEMOSTRACION) return accionBriefReal(id, { accion: 'supuestos', ...(opcionales ? { opcionales } : {}) });
  const p = s().peticiones.find((x) => x.id === id);
  if (!p?.brief) return null;
  cerrarDecisionDelBrief(id, 'seguir_con_supuestos');
  enviarBrief(p, {});
  return null;
}

/** "Revisar brief antes de enviar": Johan edita el prompt y lo envía. */
export async function enviarBriefRevisado(id: string, prompt: string, opcionales?: string[]): Promise<string | null> {
  if (!DEMOSTRACION) return accionBriefReal(id, { accion: 'enviar', prompt, ...(opcionales ? { opcionales } : {}) });
  const p = s().peticiones.find((x) => x.id === id);
  if (!p?.brief) return null;
  cerrarDecisionDelBrief(id, 'responder_brief');
  enviarBrief(p, { prompt, version: p.brief.version + (prompt !== p.brief.prompt ? 1 : 0) });
  return null;
}

// ---------------------------------------------------------------------------------------
// Hallazgos de Auditoría y Sentry (POST /api/hallazgos/:id)
// ---------------------------------------------------------------------------------------

/** Abrir la corrección crea una corrida del carril Corrección (Brayan escribe la prueba primero). */
function abrirCorreccion(hallazgoId: string) {
  const h = s().hallazgos.find((x) => x.id === hallazgoId);
  if (!h) return;
  emitir({ tipo: 'hallazgo.actualizado', hallazgo: { ...h, estado: 'aprobado' } });
  const id = siguienteCorrida();
  const rama = `factory/correccion-${id.slice(2)}`;
  const estado = estadoAlSeguir();
  emitir({
    tipo: 'corrida.actualizada',
    corrida: { id, carrilId: 'correccion', hallazgoId: h.id, repo: h.repo, rama, pasoActual: 2, intentosPaso: 0, estado, tokens: 0, inicio: ahora() },
  });
  nota('auditoria', `Corrida ${numeroCorrida(id)} iniciada: corrección de «${h.titulo}» en ${h.repo}${estado === 'en_cola' ? ' (en cola)' : ''}.`, 'IMPORTANTE');
}

function descartarHallazgo(hallazgoId: string) {
  const h = s().hallazgos.find((x) => x.id === hallazgoId);
  if (!h) return;
  emitir({ tipo: 'hallazgo.actualizado', hallazgo: { ...h, estado: 'descartado' } });
  // Un hallazgo de Sentry descartado deja su issue como ignorado: ya no cuenta como error en producción.
  const issue = s().issues.find((i) => i.hallazgoId === h.id);
  if (issue) emitir({ tipo: 'issue.actualizado', issue: { ...issue, estado: 'ignorado' } });
}

// ---------------------------------------------------------------------------------------
// Sala de juntas (POST /api/juntas, /api/juntas/:id/mensajes y /api/juntas/:id/terminar)
// ---------------------------------------------------------------------------------------

export const MAX_PARTICIPANTES = 9;

const juntaActiva = () => {
  const j = s().junta;
  return j && j.estado !== 'terminada' ? j : null;
};

/** Cuando todos llegan a su asiento, la junta queda en curso (la escena lo ve; el servidor ya la guardó). */
function esperarLlegada(junta: Junta) {
  const deshacer = useVisual.subscribe((v) => {
    const actual = juntaActiva();
    if (!actual || actual.id !== junta.id) { deshacer(); return; }
    if (['johan', ...junta.participantes].every((id) => v.enSala[id])) {
      deshacer();
      if (actual.estado === 'convocando') s().aplicar({ tipo: 'junta.actualizada', junta: { ...actual, estado: 'en_curso' } });
    }
  });
}

/** Convoca a los participantes elegidos: Johan y ellos caminan a la sala y dejan sus puestos. */
export function convocarJunta(participantes: string[], tema?: string) {
  if (juntaActiva() || !participantes.length || participantes.length > MAX_PARTICIPANTES) return;
  if (!DEMOSTRACION) {
    // El servidor la guarda y avisa por WebSocket (junta.actualizada y personaje.estado).
    void enviarJson<{ junta: Junta }>('/api/juntas', { participantes, tema: tema?.trim() || undefined }).then((r) => {
      if (r.ok) esperarLlegada(r.datos.junta);
    });
    return;
  }
  const junta: Junta = {
    id: `j-${Date.now().toString(36)}`, participantes, estado: 'convocando',
    tema: tema?.trim() || undefined, mensajes: [], inicio: ahora(),
  };
  emitir({ tipo: 'junta.actualizada', junta });
  for (const id of ['johan', ...participantes]) emitir({ tipo: 'personaje.estado', id, estado: 'en_junta' });
  esperarLlegada(junta);
}

/** El mensaje de Johan a la junta, con sus @menciones y la pregunta que responde. */
function mensajeDeJohan(junta: Junta, texto: string, respondeA?: number): Mensaje {
  const menciones = mencionesDe(texto, junta.participantes.map((id) => ({ id, nombre: s().personajes[id]?.nombre ?? id })));
  return {
    rol: 'gerente', autorId: 'johan', texto: texto.trim(), fecha: ahora(),
    ...(menciones.length ? { menciones } : {}), ...(respondeA !== undefined ? { respondeA } : {}),
  };
}

/** En modo real cada participante responde en orden, por partes; solo anima quien habla. */
async function enviarMensajeJuntaReal(junta: Junta, texto: string, respondeA?: number) {
  const ui = useUi.getState();
  ui.setAvisoChat('junta', null);
  ui.setEscribiendo('junta', true);
  const local = (cambio: (j: Junta) => Junta) => {
    const j = juntaActiva();
    if (j) s().aplicar({ tipo: 'junta.actualizada', junta: cambio(j) });
  };
  local((j) => ({ ...j, mensajes: [...j.mensajes, mensajeDeJohan(j, texto, respondeA)] }));
  let quien = '';
  let parcial = '';
  const callar = () => { if (quien) useUi.getState().setEscribiendo(quien, false); quien = ''; };
  const cuerpo = { texto: texto.trim(), aclaraciones: ui.aclaracionesJunta, ...(respondeA !== undefined ? { respondeA } : {}) };
  juntaEnVivo.id = junta.id;
  juntaEnVivo.ultima = null;
  // Los eventos se procesan en orden; una pregunta se toma su tiempo ("está escribiendo…").
  let cola = Promise.resolve();
  let errorEnRonda: string | null = null;
  const error = await leerSse(`/api/juntas/${encodeURIComponent(junta.id)}/mensajes`, cuerpo, (e) => {
    cola = cola.then(() => procesar(e));
  });
  async function procesar(e: Record<string, unknown>) {
    if (e.tipo === 'turno') {
      const autorId = String(e.autorId);
      const paraId = e.paraId ? String(e.paraId) : undefined;
      if (quien !== autorId) callar();
      quien = autorId;
      parcial = '';
      useUi.getState().setRevisandoJunta(false);
      useUi.getState().setEscribiendo(quien, true);
      local((j) => {
        // La respuesta de una aclaración ya tiene su burbuja vacía ("Nombre está escribiendo…").
        const ultima = j.mensajes.at(-1);
        if (paraId && ultima?.autorId === autorId && ultima.paraId === paraId && !ultima.texto) return j;
        const destino = paraId ? { paraId, aclaracion: 'respuesta' as const } : {};
        return { ...j, mensajes: [...j.mensajes, { rol: 'coordinador', autorId, texto: '', fecha: ahora(), ...destino }] };
      });
    }
    if (e.tipo === 'fragmento') {
      parcial += String(e.texto);
      local((j) => {
        const mensajes = [...j.mensajes];
        const ultimo = mensajes.at(-1);
        if (ultimo?.autorId === quien) mensajes[mensajes.length - 1] = { ...ultimo, texto: parcial };
        return { ...j, mensajes };
      });
    }
    if (e.tipo === 'error') errorEnRonda = String(e.mensaje);
    // Ronda de aclaraciones: las áreas revisan; nadie anima mientras tanto.
    if (e.tipo === 'revision') { callar(); useUi.getState().setRevisandoJunta(true); }
    if (e.tipo === 'pregunta') {
      const m = e.mensaje as Mensaje;
      callar();
      useUi.getState().setRevisandoJunta(false);
      // Primero "Asley está escribiendo…", luego la pregunta por palabras; después, quien responde.
      quien = m.autorId ?? '';
      useUi.getState().setEscribiendo(quien, true);
      local((j) => ({ ...j, mensajes: [...j.mensajes, { ...m, texto: '' }] }));
      await esperar(1100);
      local((j) => ({ ...j, mensajes: j.mensajes.map((x, i) => (i === j.mensajes.length - 1 ? { ...x, texto: m.texto } : x)) }));
      await esperar(Math.min(6000, m.texto.split(/\s+/).length * 35 + 300));
      callar();
      if (m.paraId) {
        quien = m.paraId;
        useUi.getState().setEscribiendo(quien, true);
        local((j) => ({ ...j, mensajes: [...j.mensajes, { rol: 'coordinador', autorId: m.paraId, paraId: m.autorId, aclaracion: 'respuesta', texto: '', fecha: ahora() }] }));
      }
    }
  }
  await cola;
  // Lo último que guardó el servidor manda (mismo contenido; sin repetir la animación).
  const final = juntaEnVivo.ultima;
  juntaEnVivo.id = null;
  juntaEnVivo.ultima = null;
  if (final) s().aplicar({ tipo: 'junta.actualizada', junta: final });
  callar();
  useUi.getState().setRevisandoJunta(false);
  useUi.getState().setEscribiendo('junta', false);
  if (error ?? errorEnRonda) useUi.getState().setAvisoChat('junta', error ?? errorEnRonda);
}

/** Johan escribe en el chat grupal; cada participante (o solo los @mencionados) responde en su turno. */
export async function enviarMensajeJunta(texto: string, respondeA?: number) {
  const junta = juntaActiva();
  if (!junta || !texto.trim() || useUi.getState().escribiendo.junta || faseDe('juntaChat')) return;
  if (!DEMOSTRACION) return enviarMensajeJuntaReal(junta, texto, respondeA);
  const actualizar = (cambios: Partial<Junta>) => {
    const j = juntaActiva();
    if (j) emitir({ tipo: 'junta.actualizada', junta: { ...j, ...cambios } });
    return j;
  };
  const deJohan = mensajeDeJohan(junta, texto, respondeA);
  actualizar({ mensajes: [...junta.mensajes, deJohan] });
  useUi.getState().setEscribiendo('junta', true);
  const tema = junta.tema ?? 'esto';
  for (const id of turnosDe(junta.participantes, deJohan.menciones)) {
    useUi.getState().setEscribiendo(id, true);
    await esperar(700 + Math.random() * 500);
    const frase = (frasesJuntaMock[id] ?? 'Sobre {tema}, estoy de acuerdo en revisarlo.').replaceAll('{tema}', tema);
    const respuesta = frase.charAt(0).toUpperCase() + frase.slice(1);
    let j = actualizar({ mensajes: [...(juntaActiva()?.mensajes ?? []), { rol: 'coordinador', autorId: id, texto: '', fecha: ahora() }] });
    const palabras = respuesta.split(' ');
    for (let i = 1; i <= palabras.length && j; i++) {
      const mensajes = [...juntaActiva()!.mensajes];
      mensajes[mensajes.length - 1] = { ...mensajes[mensajes.length - 1], texto: palabras.slice(0, i).join(' ') };
      j = actualizar({ mensajes });
      await esperar(40);
    }
    useUi.getState().setEscribiendo(id, false);
    if (!j) break;
  }
  useUi.getState().setEscribiendo('junta', false);
}

/**
 * Termina la junta: todos vuelven caminando a sus puestos y siguen con lo que tenían. No hay
 * discurso de cierre: con el servidor, Haiku genera el resumen en segundo plano y llega por
 * WebSocket (junta.actualizada); queda en el historial de juntas.
 */
export function terminarJunta() {
  const junta = juntaActiva();
  if (!junta) return;
  if (!DEMOSTRACION) {
    void enviarJson(`/api/juntas/${encodeURIComponent(junta.id)}/terminar`).then((r) => {
      if (!r.ok) useUi.getState().setAvisoChat('junta', r.error);
    });
    return;
  }
  emitir({
    tipo: 'junta.actualizada',
    junta: { ...junta, estado: 'terminada', fin: ahora(), resumenEstado: 'no_disponible', resumenMotivo: 'En la Demostración no se generan resúmenes.' },
  });
  for (const id of ['johan', ...junta.participantes]) {
    const previo = s().previoJunta[id] ?? { estado: id === 'johan' ? 'trabajando' : 'inactivo' };
    // Directo al store: el filtro de la fuente frena a quien sigue en junta.
    s().aplicar({ tipo: 'personaje.estado', id, estado: previo.estado });
    s().aplicar({ tipo: 'personaje.ahora', id, ahora: previo.ahora ?? null, corridaId: previo.corridaId ?? null });
  }
}


// ---------------------------------------------------------------------------------------
// Historial de juntas (GET /api/juntas y /api/juntas/:id): solo lee lo guardado, sin IA
// ---------------------------------------------------------------------------------------

const enHistorial = (j: Junta): JuntaEnHistorial => ({
  id: j.id, tema: j.tema, inicio: j.inicio, fin: j.fin, participantes: j.participantes, resumenEstado: j.resumenEstado,
  duracionMin: j.fin ? Math.max(0, Math.round((msDe(j.fin) - msDe(j.inicio)) / 60_000)) : 0,
});

/** Las juntas terminadas, la más reciente primero. En la Demostración, las de esta sesión. */
export async function cargarHistorialJuntas() {
  if (DEMOSTRACION) return { ok: true as const, datos: s().juntasTerminadas.map(enHistorial) };
  const r = await leerJson<{ juntas: JuntaEnHistorial[] }>('/api/juntas');
  return r.ok ? { ok: true as const, datos: r.datos.juntas } : r;
}

/**
 * "Generar resumen" (POST /api/juntas/:id/resumen): Johan lo pide a mano para una junta sin
 * resumen. Responde al instante con la junta "generando"; el resumen llega por WebSocket.
 */
export async function generarResumenJunta(id: string): Promise<string | null> {
  if (DEMOSTRACION) return 'En la Demostración no se generan resúmenes.';
  const r = await enviarJson<{ junta: Junta }>(`/api/juntas/${encodeURIComponent(id)}/resumen`);
  return r.ok ? null : r.error;
}

/**
 * Elimina una junta terminada (DELETE /api/juntas/:id): la junta, sus mensajes, su resumen y las
 * memorias que dejó en los participantes. Devuelve el error para mostrarlo, o null.
 */
export async function eliminarJunta(id: string): Promise<string | null> {
  if (DEMOSTRACION) { emitir({ tipo: 'junta.eliminada', id }); return null; }
  try {
    const r = await fetch(`/api/juntas/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin' });
    if (r.status === 401) { s().setSesion('requerida'); return 'Tu sesión venció.'; }
    if (!r.ok) return ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? 'No se pudo eliminar.';
    return null;
  } catch {
    return 'El servidor no responde.';
  }
}

/** Una conversación por su id, abierta o cerrada (el origen de una propuesta). Solo lee. */
export async function cargarConversacion(id: string) {
  if (DEMOSTRACION) {
    const c = Object.values(s().conversaciones).find((x) => x.id === id);
    return c ? { ok: true as const, datos: c } : { ok: false as const, error: 'La conversación no existe.' };
  }
  const r = await leerJson<{ conversacion: Conversacion }>(`/api/conversaciones/${encodeURIComponent(id)}`);
  return r.ok ? { ok: true as const, datos: r.datos.conversacion } : r;
}

/** Una junta con su resumen y la conversación completa. */
export async function cargarJunta(id: string) {
  const local = s().juntasTerminadas.find((j) => j.id === id);
  if (DEMOSTRACION) return local ? { ok: true as const, datos: local } : { ok: false as const, error: 'La junta no existe.' };
  const r = await leerJson<{ junta: Junta }>(`/api/juntas/${encodeURIComponent(id)}`);
  return r.ok ? { ok: true as const, datos: r.datos.junta } : r;
}

// ---------------------------------------------------------------------------------------
// Pantalla de Proyectos de Gerencia (GET /api/proyectos, POST y DELETE /api/vista-previa)
// ---------------------------------------------------------------------------------------

/** En la Demostración no hay proyectos: la vista previa corre en Docker, en el PC con el servidor. */
const SIN_DEMO = 'La pantalla de Proyectos necesita el servidor: en la Demostración no hay proyectos.';

/** Pide la lista de proyectos y el estado de la vista previa. Devuelve el error, o null. */
export async function cargarProyectos(): Promise<string | null> {
  if (DEMOSTRACION) return SIN_DEMO;
  const r = await leerJson<{ proyectos: ProyectoLocal[]; vista: EstadoVistaPrevia }>('/api/proyectos');
  if (!r.ok) return r.error;
  s().setProyectos(r.datos.proyectos, r.datos.vista);
  return null;
}

/** "Traer de GitHub": crea la carpeta proyecto con develop. */
export async function traerProyecto(repo: string): Promise<string | null> {
  if (DEMOSTRACION) return SIN_DEMO;
  const r = await enviarJson<{ proyecto: ProyectoLocal }>('/api/proyectos/traer', { repo });
  if (!r.ok) return r.error;
  s().setProyectos(s().proyectos.map((p) => (p.id === r.datos.proyecto.id ? r.datos.proyecto : p)));
  return null;
}

/** Arranca la vista previa de un proyecto (la anterior se detiene). El avance llega por WebSocket. */
export async function abrirVistaPrevia(id: string): Promise<string | null> {
  if (DEMOSTRACION) return SIN_DEMO;
  const r = await enviarJson<{ vista: EstadoVistaPrevia }>('/api/vista-previa', { id });
  if (!r.ok) return r.error;
  emitir({ tipo: 'vista.estado', vista: r.datos.vista });
  return null;
}

/** Detiene la vista previa. */
export async function cerrarVistaPrevia(): Promise<string | null> {
  if (DEMOSTRACION) return null;
  try {
    const r = await fetch('/api/vista-previa', { method: 'DELETE', credentials: 'same-origin' });
    if (r.status === 401) { s().setSesion('requerida'); return 'Tu sesión venció.'; }
    if (!r.ok) return 'No se pudo detener la vista previa.';
    const datos = (await r.json()) as { vista: EstadoVistaPrevia };
    emitir({ tipo: 'vista.estado', vista: datos.vista });
    return null;
  } catch {
    return 'El servidor no responde.';
  }
}

// ---------------------------------------------------------------------------------------
// Auditoría (fase 13): Revisar ahora y los hallazgos sin tarjeta (severidad baja)
// ---------------------------------------------------------------------------------------

const INICIO_REVISION: Record<string, string> = {
  iniciada: 'Martín empezó la revisión: los hallazgos llegan a la bandeja y a Actividad.',
  en_curso: 'Martín ya está revisando.',
  sin_lugar: 'Hay 2 corridas trabajando: la revisión arranca cuando termine una (o pídela otra vez).',
  en_pausa: 'El uso del plan llegó al tope de la semana: la revisión espera al lunes.',
  sin_ia: 'Claude no está disponible: revisa la conexión en la barra superior.',
  sin_copias: 'Falta CORRIDAS_DIR en el .env: no hay dónde clonar los repositorios.',
};

/** "Revisar ahora": responde enseguida con lo que pasó (arrancó, o por qué no). */
const SIN_DEMO_AUDITORIA = 'La revisión de Auditoría necesita el servidor: en la Demostración no se revisa nada.';

export async function revisarAuditoria(): Promise<{ ok: boolean; mensaje: string }> {
  if (DEMOSTRACION) return { ok: false, mensaje: SIN_DEMO_AUDITORIA };
  const r = await enviarJson<{ estado: string }>('/api/auditoria/revisar');
  if (!r.ok) return { ok: false, mensaje: r.error };
  return { ok: r.datos.estado === 'iniciada', mensaje: INICIO_REVISION[r.datos.estado] ?? r.datos.estado };
}

/** Corrige o descarta un hallazgo de severidad baja (los demás se deciden en su tarjeta). Devuelve el error, o null. */
export async function decidirHallazgo(id: string, accion: 'corregir' | 'descartar', motivo?: string): Promise<string | null> {
  if (DEMOSTRACION) return SIN_DEMO_AUDITORIA;
  const r = await enviarJson<{ ok: true }>(`/api/hallazgos/${encodeURIComponent(id)}`, { accion, ...(motivo ? { motivo } : {}) });
  return r.ok ? null : r.error;
}
