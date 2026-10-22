// Acciones de Johan. En modo real cada función hace su llamada HTTP (ver "Endpoints HTTP") y los
// cambios vuelven por WebSocket; las que dependen de una fase posterior no hacen nada (la interfaz
// las muestra deshabilitadas con su fase). En modo Demostración se resuelven en el navegador con
// los datos de ejemplo. Los componentes solo llaman a estas funciones.

import type { AccionDecision, ArchivoAdjunto, Brief, CarrilId, Corrida, Decision, Junta, Peticion } from '@jt/shared';
import { ahora } from '@jt/shared';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { useVisual } from '@/store/visual';
import { frasesJuntaMock, opinionesMock, respuestasMock } from '@/mock/chat';
import { armarBriefEjemplo } from '@/mock/brief';
import { corridasGuiadas, liberarEspera } from '@/mock/guion';
import { AREA_CARRIL, carrilPorId, nombrePaso, numeroCorrida, rutaDe, sugerirCarril } from '@/carriles';
import { conectar, desconectar, emitir } from './fuente';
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
  const o = d?.opciones.find((x) => x.id === opcionId);
  if (!d || !o || d.estado !== 'pendiente') return;
  const corrida = d.corridaId ? s().corridas.find((c) => c.id === d.corridaId) : undefined;
  const peticion = corrida?.peticionId ? s().peticiones.find((p) => p.id === corrida.peticionId) : undefined;

  // Responder abre el brief; la decisión se resuelve al enviar las respuestas.
  if (o.accion === 'responder_brief') {
    if (peticion) useUi.getState().abrirBrief(peticion.id);
    return;
  }
  emitir({ tipo: 'decision.resuelta', id, eleccion: opcionId, accion: o.accion, ...efectoEjemplo(d, o.accion), resueltaEn: ahora() });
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
      break;
  }
}

/** Cómo queda una decisión de ejemplo y qué pasó, para el Historial (como lo dice el servidor). */
function efectoEjemplo(d: Decision, accion: AccionDecision): { estado: 'resuelta' | 'archivada'; resultado: string } {
  if (accion === 'archivar') return { estado: 'archivada', resultado: 'Archivada por Johan.' };
  const texto: Record<AccionDecision, string> = {
    aprobar_paso: d.tipo === 'revisar_pr' ? 'PR fusionado.' : 'Paso aprobado: la corrida sigue.',
    pedir_cambios: 'Cambios pedidos: la corrida vuelve a un paso anterior.',
    cancelar_corrida: 'Corrida cancelada.',
    abrir_correccion: 'Corrección abierta.',
    descartar_hallazgo: 'Hallazgo descartado.',
    responder_brief: 'Preguntas respondidas: el brief sale hacia el área.',
    seguir_con_supuestos: 'El brief sale con los supuestos de Juan.',
    crear_peticion: 'Petición creada.',
    atender: 'Atendida por Johan.',
    archivar: 'Archivada por Johan.',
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

/** La respuesta llega por partes, como con SSE. */
export async function enviarMensaje(coordinadorId: string, texto: string) {
  if (faseDe('chat')) return;
  const ui = useUi.getState();
  if (!texto.trim() || ui.escribiendo[coordinadorId]) return;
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

/** POST /api/chat/:coordinadorId/opinion */
export async function pedirOpinion(coordinadorId: string) {
  if (faseDe('opinion')) return;
  const ui = useUi.getState();
  if (ui.escribiendo[coordinadorId]) return;
  ui.setEscribiendo(coordinadorId, true);
  await esperar(1500);
  s().agregarOpinion(coordinadorId, opinionesMock[coordinadorId] ?? opinionesMock.juan);
  useUi.getState().setEscribiendo(coordinadorId, false);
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
  return modo === 'ajuste' ? 'ajuste' : sugerirCarril(texto);
}

export interface PedidoNuevo {
  texto: string;
  carrilId: CarrilId;
  modo: Peticion['modo'];
  repo?: string;
  zip?: ArchivoAdjunto;
  archivos: ArchivoAdjunto[];
  /** "Revisar brief antes de enviar": el brief queda en revisión para editarlo. */
  revisar: boolean;
}

/**
 * Juan recibe la petición, arma el brief (en la Etapa A, el de ejemplo de Delta) y abre la
 * corrida, que espera a Johan: sus preguntas o la revisión del brief llegan a la bandeja.
 * De los adjuntos y del ZIP solo se guardan nombre, tipo y tamaño: no se sube ningún archivo.
 * Devuelve el id de la petición para mostrar su brief.
 */
export function enviarPedido({ texto, carrilId, modo, repo, zip, archivos, revisar }: PedidoNuevo): string | null {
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

/** Johan responde las preguntas de Juan: el brief sube de versión y sale hacia el área. */
export function responderPreguntas(id: string, respuestas: string[]) {
  const p = s().peticiones.find((x) => x.id === id);
  if (!p?.brief) return;
  cerrarDecisionDelBrief(id, 'responder_brief');
  enviarBrief(p, { respuestas, version: p.brief.version + 1 });
}

/** "Seguir con los supuestos": el brief sale tal como está. */
export function seguirConSupuestos(id: string) {
  const p = s().peticiones.find((x) => x.id === id);
  if (!p?.brief) return;
  cerrarDecisionDelBrief(id, 'seguir_con_supuestos');
  enviarBrief(p, {});
}

/** "Revisar brief antes de enviar": Johan edita el prompt y lo envía. */
export function enviarBriefRevisado(id: string, prompt: string) {
  const p = s().peticiones.find((x) => x.id === id);
  if (!p?.brief) return;
  cerrarDecisionDelBrief(id, 'responder_brief');
  enviarBrief(p, { prompt, version: p.brief.version + (prompt !== p.brief.prompt ? 1 : 0) });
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

/** Convoca a los participantes elegidos: Johan y ellos caminan a la sala y dejan sus puestos. */
export function convocarJunta(participantes: string[], tema?: string) {
  if (juntaActiva() || !participantes.length || participantes.length > MAX_PARTICIPANTES) return;
  const junta: Junta = {
    id: `j-${Date.now().toString(36)}`, participantes, estado: 'convocando',
    tema: tema?.trim() || undefined, mensajes: [], inicio: ahora(),
  };
  emitir({ tipo: 'junta.actualizada', junta });
  for (const id of ['johan', ...participantes]) emitir({ tipo: 'personaje.estado', id, estado: 'en_junta' });

  // Cuando todos llegan a su asiento, la junta queda en curso (en la Etapa B lo decide el servidor).
  const deshacer = useVisual.subscribe((v) => {
    const actual = juntaActiva();
    if (!actual || actual.id !== junta.id) { deshacer(); return; }
    if (['johan', ...participantes].every((id) => v.enSala[id])) {
      deshacer();
      emitir({ tipo: 'junta.actualizada', junta: { ...actual, estado: 'en_curso' } });
    }
  });
}

/** Johan escribe en el chat grupal; cada participante responde en su turno con un mensaje de ejemplo. */
export async function enviarMensajeJunta(texto: string) {
  const junta = juntaActiva();
  if (!junta || !texto.trim() || useUi.getState().escribiendo.junta || faseDe('juntaChat')) return;
  const actualizar = (cambios: Partial<Junta>) => {
    const j = juntaActiva();
    if (j) emitir({ tipo: 'junta.actualizada', junta: { ...j, ...cambios } });
    return j;
  };
  actualizar({ mensajes: [...junta.mensajes, { rol: 'gerente', autorId: 'johan', texto: texto.trim(), fecha: ahora() }] });
  useUi.getState().setEscribiendo('junta', true);
  const tema = junta.tema ?? 'esto';
  for (const id of junta.participantes) {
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

/** Termina la junta: todos vuelven caminando a sus puestos y siguen con lo que tenían. */
export function terminarJunta() {
  const junta = juntaActiva();
  if (!junta) return;
  emitir({ tipo: 'junta.actualizada', junta: { ...junta, estado: 'terminada', fin: ahora() } });
  for (const id of ['johan', ...junta.participantes]) {
    const previo = s().previoJunta[id] ?? { estado: id === 'johan' ? 'trabajando' : 'inactivo' };
    // Directo al store: el filtro de la fuente frena a quien sigue en junta.
    s().aplicar({ tipo: 'personaje.estado', id, estado: previo.estado });
    s().aplicar({ tipo: 'personaje.ahora', id, ahora: previo.ahora ?? null, corridaId: previo.corridaId ?? null });
  }
}

