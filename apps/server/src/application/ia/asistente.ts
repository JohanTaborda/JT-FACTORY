// Casos de uso de los personajes con IA (sección "Coordinadores con IA"): chat con streaming,
// memoria al cerrar, opinión formal, juntas (con aclaraciones entre áreas) y su historial. Cada llamada lleva el prompt de sistema del personaje
// (prompt base + perfil), el contexto real de la fábrica y el historial corto; su consumo se
// registra. Si Claude rechaza el token, se marca al momento y llega la alerta.
import type { AreaId, ConfigModelos, Metricas, Conversacion, Decision, Junta, JuntaEnHistorial, Memoria, Mensaje, OpinionFormal, RevisionAclaracion } from '@jt/shared';
import { esquemaRevisionPropuestas, esquemaOpinionFormal, esquemaResumenConversacion, esquemaResumenJunta, esquemaRevisionAclaracion, extraerPropuestas, mencionesDe, preguntasDeJunta, turnosDe } from '@jt/shared';
import { decisionesDePropuestas } from '../../domain/ia/propuestas';
import { ideaDeTarjeta } from '../../domain/ia/opinion';
import { filtrarAclaraciones, pedidoRevision, type Aclaracion } from '../../domain/ia/aclaraciones';
import { armarContexto, lineasDelArea } from '../../domain/ia/contexto';
import { detalleCorrida, lineasCorridasActivas, lineasTrabajo, PARTES_CORRIDA, type ParteCorrida } from '../../domain/ia/trabajo';
import { formatearHistorial, ventanaHistorial } from '../../domain/ia/historial';
import { historialJunta } from '../../domain/ia/juntas';
import { armarResumenJunta, consolidarJunta, contextoPreguntasJunta, decisionDeJunta, historialJuntas, hitoJunta, memoriasDeJunta, pedidoResumenJunta } from '../../domain/ia/juntas';
import { extraerJson } from '../../domain/ia/json';
import { memoriasDeResumen, seleccionarMemorias } from '../../domain/ia/memorias';
import { armarSistema, caracteresDe, sistemaRevision } from '../../domain/ia/prompt';
import { FUENTES_PENDIENTES } from '../../domain/office/metrics';
import type { ConversacionGuardada } from '../../ports/almacen';
import { ErrorAccesoIA, type LlamadaIA, type PuertoIA, type RespuestaIA } from '../../ports/modelo-ia';
import { contadores, estadoContadores } from '../consultar-metricas';
import type { DepsOficina } from '../dependencias';
import { crearRegistrarConsumo } from './consumo';
import type { MonitorClaude } from './monitor-claude';

/** Un personaje que conversa con IA: Juan, los coordinadores y los especialistas. */
export interface PersonajeIA {
  id: string;
  nombre: string;
  cargo: string;
  areaId: AreaId;
  /** Bloques <trabajo> y <conversacion> (data/prompts/perfiles/<id>.txt). */
  perfil: string;
}

export interface DepsAsistente extends DepsOficina {
  /** null sin CLAUDE_CODE_OAUTH_TOKEN. */
  ia: PuertoIA | null;
  modelos: ConfigModelos;
  /** Prompt base de conversación (data/prompts/base-conversacion.txt). */
  promptBase: string;
  personajes: Record<string, PersonajeIA>;
  monitor: MonitorClaude;
  /** Cambió lo que se sabe del token (por ejemplo, Claude lo rechazó): revisar las alertas ya. */
  alCambiarAcceso?: () => void;
}

/** Un error que se le puede mostrar a Johan, con su código HTTP. */
export class ErrorAsistente extends Error {
  constructor(mensaje: string, readonly status: number) {
    super(mensaje);
    this.name = 'ErrorAsistente';
  }
}

const SISTEMA_RESUMEN = 'Resumes conversaciones de trabajo de JT Factory para la memoria de un personaje. Usa solo lo que está en el texto; no inventes.';
const SISTEMA_RESUMEN_JUNTA = 'Resumes juntas de trabajo de JT Factory para el historial de Johan, el Gerente General. Usa solo lo que está en la conversación; no inventes.';
/** Cuántas juntas muestra el historial. */
const MAX_HISTORIAL_JUNTAS = 100;
const JSON_RESUMEN = 'Responde solo con un objeto JSON, sin texto antes ni después: {"resumen": "2 o 3 frases", "hechos": ["hecho clave", "…"], "importancia": 1 a 5}. Los hechos son datos o acuerdos que conviene recordar (máximo 5).';
const JSON_OPINION = 'Responde solo con un objeto JSON corto, sin texto antes ni después: {"veredicto": "buena" | "dudosa" | "mala", '
  + '"razones": ["una frase", "máximo 3"], "riesgos": ["una frase", "al menos uno, máximo 3"], "recomendacion": "una o dos frases cortas", '
  + '"supuestos": ["opcional: si te apoyas en un supuesto, en una frase"]}. Sin marcas de chat (SUPUESTO:, PROPUESTA:, PREGUNTA PARA JOHAN:).';
const JSON_MATIZ = ' Johan agregó un matiz en <matiz_de_johan>: responde primero ese matiz en "respuestaAlMatiz", en 2 o 3 frases.';
const REINTENTO_OPINION = 'Hazla más corta: como máximo 3 razones y 3 riesgos de una frase cada uno y una recomendación corta, '
  + 'sin las marcas SUPUESTO, PROPUESTA ni PREGUNTA PARA JOHAN (los supuestos van en "supuestos").';

/** Eventos de un mensaje a la junta, para el streaming. */
export interface OpcionesMensajeJunta {
  /** Ronda de aclaraciones entre áreas al final (interruptor del panel; encendida por defecto). */
  aclaraciones?: boolean;
  /** Índice del mensaje con la "Pregunta para Johan" que responde este mensaje (botón Responder). */
  respondeA?: number;
  /** Empieza la revisión de aclaraciones. */
  alRevision?: () => void;
  /** Pasó una pregunta de un participante a otro. */
  alPregunta?: (m: Mensaje) => void;
  /** Las métricas del inicio de la ronda (todos los de la ronda ven las mismas). */
  metricas?: Metricas;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;

/** Corridas que entran al contexto: las abiertas y las últimas cerradas (de ahí salen 10 por área). */
const CORRIDAS_EN_CONTEXTO = 40;

export function crearAsistente(deps: DepsAsistente) {
  const { almacen, publicador, reloj, alertas, nuevoId, ia, modelos, promptBase, personajes, monitor } = deps;
  const registrar = crearRegistrarConsumo(deps);
  const p = modelos.presupuesto;

  const personaje = (id: string) => {
    const x = personajes[id];
    if (!x) throw new ErrorAsistente(`${id} no conversa con IA: solo Juan, los coordinadores y los especialistas.`, 404);
    return x;
  };
  const nombreDe = (id?: string) => (id === 'johan' || !id ? 'Johan' : personajes[id]?.nombre ?? id);
  const sistemaDe = (x: PersonajeIA) => armarSistema(promptBase, x.perfil, x);

  /** Una llamada a Claude: comprueba que la IA esté disponible, registra el consumo y vigila el token. */
  async function llamar(llamada: LlamadaIA, alFragmento?: (t: string) => void): Promise<RespuestaIA> {
    const disponible = monitor.disponible();
    if (!disponible.ok || !ia) throw new ErrorAsistente(disponible.ok ? 'La IA no está conectada.' : disponible.motivo, 503);
    try {
      const r = await ia.responder(llamada, alFragmento);
      registrar(llamada, r.consumo);
      if (monitor.acceso()?.estado !== 'ok') { monitor.marcarOk(); deps.alCambiarAcceso?.(); }
      return r;
    } catch (e) {
      if (e instanceof ErrorAccesoIA) { monitor.marcarInvalido(e.message); deps.alCambiarAcceso?.(); }
      throw e;
    }
  }

  /** El contexto real para un personaje: métricas, lo de su área, sus memorias y las decisiones recientes. */
  function contextoDe(x: PersonajeIA, metricas?: Metricas) {
    const ahora = reloj.ahora();
    const prs = almacen.leerPrs();
    const decisiones = almacen.leerDecisiones();
    const trabajo = {
      areaId: x.areaId,
      corridas: almacen.leerCorridas(CORRIDAS_EN_CONTEXTO),
      peticiones: Object.fromEntries(almacen.leerPeticiones(CORRIDAS_EN_CONTEXTO * 2).map((q) => [q.id, q])),
      areaDe: (id: string) => personajes[id]?.areaId,
      nombreDe: (id: string) => nombreDe(id),
    };
    return armarContexto({
      ahora,
      metricas: metricas ?? contadores(almacen, ahora, alertas).metricas,
      pendientes: FUENTES_PENDIENTES,
      areaId: x.areaId,
      lineasArea: lineasDelArea(x.areaId, { prs, decisiones, ahora, corridas: lineasCorridasActivas(trabajo) }),
      trabajo: lineasTrabajo(trabajo),
      memorias: seleccionarMemorias(almacen.leerMemorias(x.id), x.id, p.maxMemorias),
      decisiones,
    }, p);
  }

  /** La herramienta consultar_corrida: el detalle real de una corrida, solo lectura. */
  async function consultarCorrida(corridaId: string, parte: string): Promise<string> {
    const corridas = almacen.leerCorridas(200);
    const c = corridas.find((x) => x.id === corridaId.trim());
    if (!c) return `No existe la corrida ${corridaId}. Usa un id de <tu_trabajo>${corridas[0] ? `, por ejemplo ${corridas[0].id}` : ''}.`;
    const que = (PARTES_CORRIDA as string[]).includes(parte) ? parte as ParteCorrida : 'resumen';
    return detalleCorrida(c, c.peticionId ? almacen.leerPeticion(c.peticionId) ?? undefined : undefined, que, (id) => nombreDe(id));
  }

  const lineas = (mensajes: Mensaje[]) => mensajes
    .map((m) => `${nombreDe(m.rol === 'gerente' ? 'johan' : m.autorId)}${m.paraId ? ` → ${nombreDe(m.paraId)}` : ''}: ${m.texto}`).join('\n');

  /** Pide a Haiku un JSON que cumpla el esquema; si no cumple, reintenta una vez. */
  async function pedirJson<T>(
    llamada: LlamadaIA, validar: (x: unknown) => { success: true; data: T } | { success: false; error: { message: string } }, reintento = '',
  ): Promise<T | null> {
    let mensaje = llamada.mensaje;
    for (let intento = 0; intento < 2; intento++) {
      const r = await llamar({ ...llamada, mensaje });
      const v = validar(extraerJson(r.texto));
      if (v.success) return v.data;
      mensaje = `${llamada.mensaje}\n\nTu respuesta anterior no cumplió el formato (${v.error.message.slice(0, 200)}). ${reintento}${reintento ? ' ' : ''}Responde solo con el JSON pedido.`;
    }
    return null;
  }

  /**
   * Las líneas PROPUESTA de un mensaje se vuelven decisiones de la bandeja (del área de quien la
   * hizo, con el enlace a su origen). Una misma propuesta no se repite.
   */
  function registrarPropuestas(m: Mensaje, x: PersonajeIA, origen: NonNullable<Decision['origen']>, donde: string) {
    const { propuestas } = extraerPropuestas(m.texto);
    if (!propuestas.length) return;
    const ahora = reloj.ahora();
    const nuevas = decisionesDePropuestas(propuestas, x, origen, donde, almacen.leerDecisiones(), ahora, () => `d-${nuevoId()}`);
    if (!nuevas.length) return;
    almacen.guardar({
      decisiones: nuevas,
      actividad: nuevas.map((d) => ({ id: `a-${nuevoId()}`, fecha: ahora, areaId: d.areaOrigenId, texto: `Llegó a la bandeja: ${d.titulo}`, etiqueta: 'DECISIÓN' as const })),
    });
    for (const d of nuevas) publicador.publicar({ tipo: 'decision.nueva', decision: d });
    const { metricas, niveles } = estadoContadores(almacen, ahora, alertas);
    publicador.publicar({ tipo: 'metricas.actualizadas', metricas, niveles });
  }

  // -------------------------------------------------------------------------------------
  // Chat
  // -------------------------------------------------------------------------------------

  async function conversar(personajeId: string, texto: string, alFragmento?: (t: string) => void): Promise<Mensaje> {
    const x = personaje(personajeId);
    const disponible = monitor.disponible();
    if (!disponible.ok) throw new ErrorAsistente(disponible.motivo, 503);
    const ahora = reloj.ahora();
    const c: ConversacionGuardada = almacen.leerConversacion(x.id)
      ?? { id: `c-${nuevoId()}`, coordinadorId: x.id, mensajes: [], resumida: false, estado: 'abierta', resumidoHasta: 0, actualizada: ahora };
    const pregunta: Mensaje = { rol: 'gerente', autorId: 'johan', texto: texto.trim(), fecha: ahora };
    c.mensajes.push(pregunta);

    // Lo que salió del historial corto se resume (junto con el resumen anterior) antes de responder.
    const { recientes, anteriores } = ventanaHistorial(c.mensajes, p);
    if (anteriores.length > c.resumidoHasta) {
      const nuevos = anteriores.slice(c.resumidoHasta);
      const r = await llamar({
        uso: 'memoria', personajeId: x.id, modelo: modelos.usos.memoria, sistema: SISTEMA_RESUMEN,
        mensaje: `${c.resumenAnterior ? `<resumen_anterior>\n${c.resumenAnterior}\n</resumen_anterior>\n` : ''}<mensajes>\n${lineas(nuevos)}\n</mensajes>\n`
          + `Actualiza el resumen de la conversación entre Johan y ${x.nombre} con estos mensajes, en 2 o 3 frases. Responde solo con el resumen.`,
      });
      c.resumenAnterior = r.texto.trim().slice(0, caracteresDe(p.historial) / 2);
      c.resumidoHasta = anteriores.length;
    }

    const historial = formatearHistorial(c.resumenAnterior, recientes.slice(0, -1), x.nombre);
    const mensaje = [contextoDe(x), historial, `Johan: ${pregunta.texto}`].filter(Boolean).join('\n');
    const r = await llamar({ uso: 'conversacion', personajeId: x.id, modelo: modelos.usos.conversacion, sistema: sistemaDe(x), mensaje, consultarCorrida }, alFragmento);

    const respuesta: Mensaje = { rol: 'coordinador', autorId: x.id, texto: r.texto.trim(), fecha: reloj.ahora() };
    c.mensajes.push(respuesta);
    c.actualizada = respuesta.fecha;
    almacen.guardar({ conversaciones: [c] });
    registrarPropuestas(respuesta, x, { tipo: 'conversacion', id: c.id, personajeId: x.id }, 'el chat');
    return respuesta;
  }

  /** Una conversación por su id, abierta o cerrada (el enlace de una propuesta). Solo lee. */
  function conversacion(id: string): Conversacion {
    const c = almacen.leerConversacionPorId(id);
    if (!c) throw new ErrorAsistente('La conversación no existe.', 404);
    return { id: c.id, coordinadorId: c.coordinadorId, mensajes: c.mensajes, resumida: c.resumida };
  }

  /** Cierra la conversación: Haiku la resume y extrae los hechos clave, que quedan como memoria. */
  async function cerrar(personajeId: string): Promise<{ memorias: number }> {
    const x = personaje(personajeId);
    const c = almacen.leerConversacion(x.id);
    if (!c) return { memorias: 0 };
    const cerrada: ConversacionGuardada = { ...c, estado: 'cerrada', resumida: true, actualizada: reloj.ahora() };
    if (!c.mensajes.some((m) => m.rol === 'coordinador')) {
      almacen.guardar({ conversaciones: [cerrada] });
      return { memorias: 0 };
    }
    const fecha = reloj.ahora();
    const texto = `${c.resumenAnterior ? `<resumen_anterior>\n${c.resumenAnterior}\n</resumen_anterior>\n` : ''}<mensajes>\n${lineas(c.mensajes.slice(c.resumidoHasta))}\n</mensajes>`;
    const resumen = await pedirJson({
      uso: 'memoria', personajeId: x.id, modelo: modelos.usos.memoria, sistema: SISTEMA_RESUMEN,
      mensaje: `${texto}\nResume la conversación entre Johan y ${x.nombre} para la memoria de ${x.nombre}. ${JSON_RESUMEN}`,
    }, (v) => esquemaResumenConversacion.safeParse(v));

    // Sin un resumen válido se guarda lo que dijo Johan, tal cual: nada inventado.
    const memorias: Memoria[] = resumen
      ? memoriasDeResumen(resumen, x.id, fecha, () => `m-${nuevoId()}`)
      : [{
        id: `m-${nuevoId()}`, coordinadorId: x.id, tipo: 'resumen', importancia: 2, fecha,
        contenido: `Conversación del ${fechaCorta(fecha)}. Johan dijo: ${c.mensajes.filter((m) => m.rol === 'gerente').map((m) => `«${m.texto}»`).join(' ').slice(0, 300)}`,
      }];
    almacen.guardar({ conversaciones: [cerrada], memorias });
    return { memorias: memorias.length };
  }

  /**
   * Opinión formal: JSON validado con Zod (al menos un riesgo); si no cumple, un reintento. Desde
   * una tarjeta (`decisionId`), la idea es la tarjeta con su contexto, `idea` es un matiz opcional y
   * la opinión queda en la tarjeta.
   */
  async function opinion(personajeId: string, idea?: string, decisionId?: string): Promise<OpinionFormal> {
    const x = personaje(personajeId);
    const tarjeta = decisionId ? almacen.leerDecisiones().find((d) => d.id === decisionId) : undefined;
    if (decisionId && !tarjeta) throw new ErrorAsistente('La tarjeta no existe.', 404);
    let sobre: string | undefined;
    if (tarjeta) {
      sobre = ideaDeTarjeta(tarjeta, {
        junta: tarjeta.origen?.tipo === 'junta' ? almacen.leerJunta(tarjeta.origen.id) : null,
        pr: tarjeta.prUrl ? almacen.leerPrs().find((pr) => pr.url === tarjeta.prUrl) : undefined,
        nombreDe: (id) => nombreDe(id), ahora: reloj.ahora(), matiz: idea,
      });
    } else {
      const c = almacen.leerConversacion(x.id);
      sobre = idea?.trim() || [...(c?.mensajes ?? [])].reverse().find((m) => m.rol === 'gerente')?.texto;
    }
    if (!sobre) throw new ErrorAsistente('Escribe primero la idea que quieres que evalúe.', 400);
    const conMatiz = !!tarjeta && !!idea?.trim();
    const o = await pedirJson({
      uso: 'opinion', personajeId: x.id, modelo: modelos.usos.opinion, sistema: sistemaDe(x),
      mensaje: `${contextoDe(x)}\n<idea>\n${sobre}\n</idea>\n`
        + `Johan te pide tu opinión formal sobre ${tarjeta ? 'esta tarjeta de su bandeja' : 'esta idea'}, desde tu área. ${JSON_OPINION}${conMatiz ? JSON_MATIZ : ''}`,
    }, (v) => {
      const r = esquemaOpinionFormal.safeParse(v);
      if (r.success && conMatiz && !r.data.respuestaAlMatiz) return { success: false as const, error: { message: 'falta "respuestaAlMatiz", la respuesta al matiz de Johan' } };
      return r;
    }, REINTENTO_OPINION);
    if (!o) throw new ErrorAsistente('La opinión no llegó en el formato esperado. Intenta de nuevo.', 502);
    const fecha = reloj.ahora();
    const conOpinion = tarjeta && { ...tarjeta, opinion: { personajeId: x.id, fecha, opinion: o, ...(idea?.trim() ? { matiz: idea.trim() } : {}) } };
    almacen.guardar({
      ...(conOpinion ? { decisiones: [conOpinion] } : {}),
      memorias: [{
        id: `m-${nuevoId()}`, coordinadorId: x.id, tipo: 'opinion', importancia: 3, fecha,
        contenido: `Opinión formal sobre ${tarjeta ? `la tarjeta «${tarjeta.titulo}»` : `«${sobre.slice(0, 120)}»`}: ${o.veredicto}. ${o.recomendacion}`,
      }],
    });
    if (conOpinion) publicador.publicar({ tipo: 'decision.actualizada', decision: conOpinion });
    return o;
  }

  // -------------------------------------------------------------------------------------
  // Corregir un supuesto desde la tarjeta de una junta terminada
  // -------------------------------------------------------------------------------------

  function supuestoDeTarjeta(decisionId: string, indice: number) {
    const d = almacen.leerDecisiones().find((x) => x.id === decisionId);
    const s = d?.supuestos?.[indice];
    if (!d || !s) throw new ErrorAsistente('El supuesto no existe en esa tarjeta.', 404);
    return { d, s };
  }

  /**
   * Johan corrige un supuesto en la tarjeta: queda tachado con su valor, en la memoria de quien lo
   * hizo y en la junta. No llama a la IA ni crea otra tarjeta. Una opinión ya dada queda marcada
   * como anterior a la corrección.
   */
  function corregirSupuesto(decisionId: string, indice: number, texto: string): Decision {
    const { d, s } = supuestoDeTarjeta(decisionId, indice);
    const correccion = texto.trim();
    if (!correccion) throw new ErrorAsistente('Escribe la corrección.', 400);
    const fecha = reloj.ahora();
    const actualizada: Decision = {
      ...d,
      // Una corrección nueva deja sin efecto la revisión anterior ("Pedir que revise" vuelve a aparecer).
      supuestos: d.supuestos!.map((x, i) => {
        if (i !== indice) return x;
        const { revision: _, ...resto } = x;
        return { ...resto, correccion: { texto: correccion, fecha } };
      }),
      ...(d.opinion ? { opinion: { ...d.opinion, anteriorACorreccion: true } } : {}),
    };
    const j = d.origen?.tipo === 'junta' ? almacen.leerJunta(d.origen.id) : null;
    almacen.guardar({
      decisiones: [actualizada],
      ...(j ? { juntas: [{ ...j, correcciones: [...(j.correcciones ?? []), { autorId: s.autorId, supuesto: s.texto, correccion, fecha }] }] } : {}),
      memorias: [{
        id: `m-${nuevoId()}`, coordinadorId: s.autorId, tipo: 'hecho', importancia: 4, fecha, ...(j ? { origenId: j.id } : {}),
        contenido: `Johan corrigió tu supuesto «${s.texto.replace(/\.$/, '')}»${j?.tema ? ` de la junta «${j.tema}»` : ''}: ${correccion}.`,
      }],
    });
    publicador.publicar({ tipo: 'decision.actualizada', decision: actualizada });
    return actualizada;
  }

  /** "Pedir que revise": quien hizo el supuesto revisa sus propuestas de la tarjeta con el dato corregido. */
  async function revisarConCorreccion(decisionId: string, indice: number): Promise<Decision> {
    const { d, s } = supuestoDeTarjeta(decisionId, indice);
    if (!s.correccion) throw new ErrorAsistente('Corrige primero el supuesto.', 409);
    const suyas = (d.items ?? []).filter((i) => i.estado === 'pendiente' && i.autores.includes(s.autorId));
    if (!suyas.length) throw new ErrorAsistente(`${nombreDe(s.autorId)} no tiene propuestas pendientes en esta tarjeta.`, 400);
    const x = personaje(s.autorId);
    const j = d.origen?.tipo === 'junta' ? almacen.leerJunta(d.origen.id) : null;
    const r = await pedirJson({
      uso: 'junta', personajeId: x.id, modelo: modelos.usos.junta, sistema: sistemaDe(x),
      mensaje: `${j ? `${encabezadoJunta(j)}\n` : ''}<supuesto_corregido>\nTu supuesto: «${s.texto}»\nCorrección de Johan: «${s.correccion.texto}»\n</supuesto_corregido>\n`
        + `<tus_propuestas>\n${suyas.map((i) => `- id ${i.id}: ${i.texto}`).join('\n')}\n</tus_propuestas>\n`
        + 'Revisa cada propuesta con el dato corregido. Responde solo con un objeto JSON: {"propuestas": [ ... ]}, una entrada por propuesta. '
        + 'Si cambia: {"id": "id de la lista", "cambia": true, "texto": "la propuesta completa revisada, con todas sus condiciones, sin acortarla"}. '
        + 'Si no cambia: {"id": "id de la lista", "cambia": false, "motivo": "por qué no cambia, en una frase"}. '
        + 'Sin marcas de chat (SUPUESTO:, PROPUESTA:, PREGUNTA PARA JOHAN:).',
    }, (v) => esquemaRevisionPropuestas.safeParse(v));
    // El consumo de los intentos fallidos ya quedó registrado en Uso del plan (cada llamada lo registra).
    if (!r) throw new ErrorAsistente(`${x.nombre} no pudo revisar sus propuestas: la respuesta no llegó en el formato esperado dos veces. Reintenta.`, 502);
    const revision = new Map(r.propuestas.filter((p) => suyas.some((i) => i.id === p.id)).map((p) => [p.id, p]));
    const resultados = [...revision.values()].map((p) => (p.cambia === false ? { itemId: p.id, cambio: false, motivo: p.motivo! } : { itemId: p.id, cambio: true }));
    const actualizada: Decision = {
      ...d,
      supuestos: d.supuestos!.map((x, i) => (i === indice ? { ...x, revision: { correccionFecha: s.correccion!.fecha, fecha: reloj.ahora(), resultados } } : x)),
      items: d.items!.map((i) => {
        const p = revision.get(i.id);
        if (!p) return i;
        if (p.cambia === false) return { ...i, sinCambios: p.motivo! };
        const { sinCambios: _, ...resto } = i;
        return { ...resto, texto: p.texto!, textoAnterior: i.textoAnterior ?? i.texto, actualizada: true };
      }),
    };
    almacen.guardar({ decisiones: [actualizada] });
    publicador.publicar({ tipo: 'decision.actualizada', decision: actualizada });
    return actualizada;
  }

  // -------------------------------------------------------------------------------------
  // Juntas
  // -------------------------------------------------------------------------------------

  const publicarJunta = (j: Junta) => publicador.publicar({ tipo: 'junta.actualizada', junta: j });

  function convocar(participantes: string[], tema?: string): Junta {
    if (almacen.leerJuntaActiva()) throw new ErrorAsistente('Ya hay una junta en curso.', 409);
    for (const id of participantes) personaje(id);
    const j: Junta = { id: `j-${nuevoId()}`, participantes, estado: 'convocando', mensajes: [], inicio: reloj.ahora() };
    if (tema?.trim()) j.tema = tema.trim();
    almacen.guardar({ juntas: [j] });
    publicarJunta(j);
    for (const id of ['johan', ...participantes]) publicador.publicar({ tipo: 'personaje.estado', id, estado: 'en_junta' });
    return j;
  }

  const juntaAbierta = (id: string) => {
    const j = almacen.leerJunta(id);
    if (!j || j.estado === 'terminada') throw new ErrorAsistente('La junta no existe o ya terminó.', 404);
    return j;
  };
  const encabezadoJunta = (j: Junta) =>
    `<junta>\nTema: ${j.tema ?? 'sin tema definido'}.\nParticipantes: Johan, ${j.participantes.map(nombreDe).join(', ')}.\n</junta>`;

  /** Johan escribe; cada participante responde en orden, desde su área, con streaming. */
  async function mensajeJunta(
    id: string, texto: string, alFragmento?: (autorId: string, t: string, paraId?: string) => void, opciones: OpcionesMensajeJunta = {},
  ): Promise<Junta> {
    let j = juntaAbierta(id);
    const disponible = monitor.disponible();
    if (!disponible.ok) throw new ErrorAsistente(disponible.motivo, 503);
    // "@Nombre": solo responden los mencionados, en su orden, y no hay ronda de aclaraciones.
    const menciones = mencionesDe(texto, j.participantes.map((pid) => personaje(pid)));
    const respondeA = opciones.respondeA !== undefined && preguntasDeJunta(j.mensajes).some((q) => q.indice === opciones.respondeA) ? opciones.respondeA : undefined;
    const deJohan: Mensaje = {
      rol: 'gerente', autorId: 'johan', texto: texto.trim(), fecha: reloj.ahora(),
      ...(menciones.length ? { menciones } : {}), ...(respondeA !== undefined ? { respondeA } : {}),
    };
    j = { ...j, estado: 'en_curso', mensajes: [...j.mensajes, deJohan] };
    almacen.guardar({ juntas: [j] });
    publicarJunta(j);
    const turnos = turnosDe(j.participantes, menciones);
    // Todos los de la ronda ven las mismas cifras: las del inicio de la ronda.
    const metricas = contadores(almacen, reloj.ahora(), alertas).metricas;
    for (const pid of turnos) {
      const x = personaje(pid);
      const historial = historialJunta(j.mensajes, x.id, (id) => nombreDe(id), modelos.usos.junta.historialMaxTokens);
      const preguntas = contextoPreguntasJunta(j.mensajes, (id) => nombreDe(id), x.id);
      const mensaje = `${contextoDe(x, metricas)}\n${encabezadoJunta(j)}\n${preguntas ? `${preguntas}\n` : ''}<mensajes>\n${historial}\n</mensajes>\n`
        + `Es tu turno en la junta${menciones.includes(x.id) ? ' (Johan te habló directamente)' : ''}. `
        + `Responde como ${x.nombre}, desde tu área, en un párrafo corto; no repitas lo que ya dijeron. `
        + 'Si te falta un dato, sigue con un SUPUESTO. Solo si la respuesta cambia la decisión y no se puede seguir con un supuesto, '
        + 'termina con una línea PREGUNTA PARA JOHAN: <una pregunta> (como máximo una). Es distinto de una propuesta, que sigue con PROPUESTA:.';
      const r = await llamar({ uso: 'junta', personajeId: x.id, modelo: modelos.usos.junta, sistema: sistemaDe(x), mensaje, consultarCorrida }, (t) => alFragmento?.(x.id, t));
      // Las propuestas de una junta no van a la bandeja mientras dura: se juntan al terminar.
      j = { ...j, mensajes: [...j.mensajes, { rol: 'coordinador', autorId: x.id, texto: r.texto.trim(), fecha: reloj.ahora() }] };
      almacen.guardar({ juntas: [j] });
      publicarJunta(j);
    }
    const respuestas = j.mensajes.slice(-turnos.length);
    if (menciones.length || opciones.aclaraciones === false || turnos.length < 2) return j;
    return rondaAclaraciones(j, respuestas, alFragmento, { ...opciones, metricas });
  }

  /**
   * Ronda de aclaraciones: cada participante revisa lo que dijeron los demás (Sonnet, esfuerzo bajo,
   * salida corta). Pasan las preguntas críticas que el filtro deja (máximo por ronda en
   * data/modelos.json) y el preguntado responde con streaming. Sin repreguntas: vuelve a Johan.
   */
  async function rondaAclaraciones(
    junta: Junta, respuestas: Mensaje[], alFragmento: ((autorId: string, t: string, paraId?: string) => void) | undefined, opciones: OpcionesMensajeJunta,
  ): Promise<Junta> {
    let j = junta;
    const config = modelos.usos.junta.aclaraciones;
    const participantes = j.participantes.map((pid) => personaje(pid));
    opciones.alRevision?.();
    const propuestas = await Promise.all(participantes.map(async (x) => {
      let revision: RevisionAclaracion | null = null;
      try {
        const r = await llamar({ uso: 'junta', personajeId: x.id, modelo: config.revision, sistema: sistemaRevision(x.perfil, x), mensaje: pedidoRevision(x, j.tema, respuestas, participantes) });
        const v = esquemaRevisionAclaracion.safeParse(extraerJson(r.texto));
        revision = v.success ? v.data : null;           // fuera de formato: no pregunta (sin reintento)
      } catch (e) {
        if (e instanceof ErrorAccesoIA) throw e;
      }
      return { autorId: x.id, revision };
    }));

    for (const a of filtrarAclaraciones(propuestas, respuestas, j.participantes, config.maxPorRonda)) {
      const pregunta: Mensaje = { rol: 'coordinador', autorId: a.autorId, paraId: a.paraId, aclaracion: 'pregunta', texto: a.pregunta, fecha: reloj.ahora() };
      j = { ...j, mensajes: [...j.mensajes, pregunta] };
      almacen.guardar({ juntas: [j] });
      publicarJunta(j);
      opciones.alPregunta?.(pregunta);
      const r = await responderAclaracion(j, a, alFragmento, opciones.metricas);
      const respuesta: Mensaje = { rol: 'coordinador', autorId: a.paraId, paraId: a.autorId, aclaracion: 'respuesta', texto: r, fecha: reloj.ahora() };
      j = { ...j, mensajes: [...j.mensajes, respuesta] };
      almacen.guardar({ juntas: [j] });
      publicarJunta(j);
    }
    return j;
  }

  /** El preguntado responde solo eso, con streaming y el modelo de conversación; cuenta en "Juntas". */
  async function responderAclaracion(
    j: Junta, a: Aclaracion, alFragmento?: (autorId: string, t: string, paraId?: string) => void, metricas?: Metricas,
  ): Promise<string> {
    const x = personaje(a.paraId);
    const historial = historialJunta(j.mensajes, x.id, (id) => nombreDe(id), modelos.usos.junta.historialMaxTokens);
    const mensaje = `${contextoDe(x, metricas)}\n${encabezadoJunta(j)}\n<mensajes>\n${historial}\n</mensajes>\n`
      + `${nombreDe(a.autorId)} te pregunta, citando lo que dijiste («${a.cita}»): «${a.pregunta}». `
      + `Responde como ${x.nombre} y desde tu área. Empieza con la respuesta directa a la pregunta, en la primera frase; `
      + 'después, si hace falta, agrega como máximo 3 o 4 frases. No repitas la pregunta ni hagas preguntas de vuelta.';
    const r = await llamar({ uso: 'junta', personajeId: x.id, modelo: modelos.usos.conversacion, sistema: sistemaDe(x), mensaje }, (t) => alFragmento?.(x.id, t, a.autorId));
    return r.texto.trim();
  }

  /**
   * Termina la junta: todos vuelven a su puesto al instante, sin discurso de cierre. En segundo
   * plano, Haiku (data/modelos.json, uso memoria) genera el resumen, que se valida con Zod, se
   * guarda con la junta y queda como memoria de cada participante. `resumen` nunca falla: sin
   * resumen, la junta queda con el motivo y su conversación completa.
   */
  function terminarJunta(id: string): { junta: Junta; resumen: Promise<Junta> } {
    const abierta = juntaAbierta(id);
    const disponible = monitor.disponible();
    const motivo = !abierta.mensajes.some((m) => m.rol === 'coordinador') ? 'Nadie intervino en la junta.'
      : !disponible.ok ? disponible.motivo
      : !ia ? 'La IA no está conectada.'
      : null;
    const j: Junta = {
      ...abierta, estado: 'terminada', fin: reloj.ahora(),
      ...(motivo ? { resumenEstado: 'no_disponible' as const, resumenMotivo: motivo } : { resumenEstado: 'generando' as const }),
    };
    almacen.guardar({ juntas: [j] });
    publicarJunta(j);
    for (const pid of ['johan', ...j.participantes]) publicador.publicar({ tipo: 'personaje.estado', id: pid, estado: 'inactivo' });
    // Sin resumen posible, la tarjeta de propuestas sale ya, sin fusionar.
    if (motivo) cerrarJunta(j, null);
    return { junta: j, resumen: motivo ? Promise.resolve(j) : resumirJunta(j, true) };
  }

  /**
   * Al terminar, un solo hito de Actividad y, si quedaron propuestas o preguntas para Johan sin
   * responder, una sola tarjeta "Propuestas de la junta «tema»". Solo una vez por junta.
   */
  function cerrarJunta(j: Junta, fusion: Parameters<typeof consolidarJunta>[1], supuestosResumidos: Parameters<typeof consolidarJunta>[3] = null) {
    if (almacen.leerDecisiones().some((d) => d.origen?.tipo === 'junta' && d.origen.id === j.id)) return;
    const ahora = reloj.ahora();
    const consolidado = consolidarJunta(j, fusion, () => `i-${nuevoId()}`, supuestosResumidos);
    const d = decisionDeJunta(j, consolidado, `d-${nuevoId()}`, ahora);
    const hito = hitoJunta(j, consolidado);
    almacen.guardar({
      decisiones: d ? [d] : [],
      actividad: [{ id: `a-${nuevoId()}`, fecha: ahora, areaId: 'gerencia', texto: hito }],
    });
    if (d) publicador.publicar({ tipo: 'decision.nueva', decision: d });
    publicador.publicar({ tipo: 'notificacion', areaId: 'gerencia', texto: hito });
    if (d) {
      const { metricas, niveles } = estadoContadores(almacen, ahora, alertas);
      publicador.publicar({ tipo: 'metricas.actualizadas', metricas, niveles });
    }
  }

  /** Haiku resume la junta y fusiona sus propuestas; con `alTerminar`, después sale la tarjeta. */
  async function resumirJunta(j: Junta, alTerminar = false): Promise<Junta> {
    const participantes = j.participantes.map((pid) => personajes[pid]).filter((x): x is PersonajeIA => !!x);
    let final: Junta;
    let fusion: Parameters<typeof consolidarJunta>[1] = null;
    let supuestosResumidos: Parameters<typeof consolidarJunta>[3] = null;
    try {
      const r = await pedirJson({
        uso: 'memoria', modelo: modelos.usos.memoria, sistema: SISTEMA_RESUMEN_JUNTA,
        mensaje: pedidoResumenJunta(j, participantes, caracteresDe(p.historial * 4)),
      }, (v) => esquemaResumenJunta.safeParse(v));
      fusion = r?.propuestas ?? null;
      supuestosResumidos = r?.supuestos ?? null;
      final = r
        ? { ...j, resumenEstado: 'listo', resumen: armarResumenJunta(r, j, participantes, reloj.ahora()) }
        : { ...j, resumenEstado: 'no_disponible', resumenMotivo: 'El resumen no llegó en el formato esperado.' };
    } catch (e) {
      final = { ...j, resumenEstado: 'no_disponible', resumenMotivo: `No se pudo generar el resumen: ${e instanceof Error ? e.message : String(e)}` };
    }
    almacen.guardar({
      juntas: [final],
      ...(final.resumen ? { memorias: memoriasDeJunta(final, final.resumen, reloj.ahora(), () => `m-${nuevoId()}`) } : {}),
    });
    publicarJunta(final);
    if (alTerminar) cerrarJunta(final, fusion, supuestosResumidos);
    return final;
  }

  /**
   * "Generar resumen": Johan lo pide a mano para una junta terminada sin resumen. Es la única forma
   * de volver a intentarlo; nunca se reintenta solo.
   */
  function generarResumen(id: string): { junta: Junta; resumen: Promise<Junta> } {
    const actual = junta(id);
    if (actual.estado !== 'terminada') throw new ErrorAsistente('La junta no ha terminado.', 409);
    if (actual.resumenEstado === 'listo') throw new ErrorAsistente('La junta ya tiene resumen.', 409);
    if (actual.resumenEstado === 'generando') throw new ErrorAsistente('El resumen ya se está generando.', 409);
    if (!actual.mensajes.some((m) => m.rol === 'coordinador')) throw new ErrorAsistente('Nadie intervino en la junta: no hay nada que resumir.', 400);
    const disponible = monitor.disponible();
    if (!disponible.ok) throw new ErrorAsistente(disponible.motivo, 503);
    if (!ia) throw new ErrorAsistente('La IA no está conectada.', 503);
    const { resumenMotivo: _motivo, ...resto } = actual;
    const j: Junta = { ...resto, resumenEstado: 'generando' };
    almacen.guardar({ juntas: [j] });
    publicarJunta(j);
    return { junta: j, resumen: resumirJunta(j) };
  }

  /**
   * Elimina una junta terminada: la junta (con sus mensajes y su resumen) y las memorias que dejó en
   * los participantes. El borrado queda en el registro de eventos, sin el contenido.
   */
  function eliminarJunta(id: string): { memorias: number } {
    const j = junta(id);
    if (j.estado !== 'terminada') throw new ErrorAsistente('No se puede eliminar una junta en curso.', 409);
    const memorias = j.participantes.flatMap((pid) => almacen.leerMemorias(pid)).filter((m) => m.origenId === j.id).map((m) => m.id);
    almacen.guardar({
      borrar: { juntas: [j.id], memorias },
      eventos: [{
        tipo: 'junta.eliminada', fecha: reloj.ahora(),
        payload: { id: j.id, inicio: j.inicio, participantes: j.participantes, mensajes: j.mensajes.length, memorias: memorias.length },
      }],
    });
    publicador.publicar({ tipo: 'junta.eliminada', id: j.id });
    return { memorias: memorias.length };
  }

  /** El historial de Johan: lo guardado, sin llamar a la IA. */
  const historial = (): JuntaEnHistorial[] => historialJuntas(almacen.leerJuntas(MAX_HISTORIAL_JUNTAS));

  /** Una junta con su resumen y la conversación completa. */
  function junta(id: string): Junta {
    const j = almacen.leerJunta(id);
    if (!j) throw new ErrorAsistente('La junta no existe.', 404);
    return j;
  }

  /** Al arrancar: un resumen que el reinicio dejó a medias queda sin resumen (no se repite la llamada). */
  function alArrancar() {
    const pendientes = almacen.leerJuntas(MAX_HISTORIAL_JUNTAS).filter((j) => j.resumenEstado === 'generando');
    if (!pendientes.length) return;
    almacen.guardar({
      juntas: pendientes.map((j): Junta => ({ ...j, resumenEstado: 'no_disponible', resumenMotivo: 'El servidor se reinició antes de terminar el resumen.' })),
    });
  }

  return { conversar, cerrar, opinion, convocar, mensajeJunta, terminarJunta, historialJuntas: historial, junta, generarResumen, eliminarJunta, conversacion, corregirSupuesto, revisarConCorreccion, alArrancar };
}

export type Asistente = ReturnType<typeof crearAsistente>;
