// Juntas (secciones "Panel de la junta" e "Historial de juntas"): el pedido del resumen que
// Haiku genera al terminar, cómo se arma y se guarda como memoria, y el historial de Johan.
import type { AreaId, Decision, ItemPropuesta, Junta, JuntaEnHistorial, Memoria, Mensaje, PreguntaJohan, ResumenJunta, ResumenJuntaIA, SupuestoJunta } from '@jt/shared';
import { extraerMarcas, horasEntre, MAX_PREGUNTAS_ABIERTAS, preguntaParecida, preguntasDeJunta, respuestaDePregunta } from '@jt/shared';
import { clavePropuesta } from './propuestas';
import { caracteresDe } from './prompt';

export interface ParticipanteJunta {
  id: string;
  nombre: string;
  cargo: string;
  areaId: AreaId;
}

const JSON_RESUMEN_JUNTA = 'Responde solo con un objeto JSON, sin texto antes ni después: '
  + '{"tema": "el tema en una frase", "aportes": [{"areaId": "id del área", "aporte": "lo que aportó esa área, en una o dos frases"}], '
  + '"acuerdos": ["acuerdo concreto"], "pendientes": ["decisión que quedó pendiente"]}. '
  + 'Un aporte por área que habló, con el id de área de la lista. Usa solo lo que está en la conversación; si no hubo acuerdos o pendientes, deja la lista vacía. '
  + 'Agrega "propuestas": [{"texto": "la propuesta", "autores": ["id de quien la propuso"], "matices": [{"personajeId": "id", "matiz": "lo que aportó"}]}] '
  + 'con las de la lista de propuestas. Fusiona en una sola, con todos sus autores y todas sus condiciones, las que apuntan al mismo objetivo, '
  + 'incluso si una es condición o parte de la otra; anota el matiz que aportó cada uno. Solo deja separadas las que son decisiones distintas. '
  + 'Ejemplo de fusión: «Piloto de reservas condicionado a fusionar el PR de pagos» y «Condiciones de salida del piloto: cero errores de pago» '
  + '→ «Piloto de reservas, condicionado a fusionar el PR de pagos y con salida si hay errores de pago». '
  + 'Ejemplo de propuestas separadas: «Piloto de reservas con 20 clientes» y «Subir el precio del plan Pro»: son decisiones distintas. '
  + 'No inventes propuestas (lista vacía si no hay). '
  + 'Agrega "supuestos": [{"autorId": "id", "texto": "el supuesto"}] con los de la lista de supuestos, cada uno resumido en una sola línea corta (lista vacía si no hay).';

/** El pedido a Haiku: tema, participantes con su área y la conversación (lo más reciente, si no cabe). */
export function pedidoResumenJunta(j: Junta, participantes: ParticipanteJunta[], maxCaracteres: number): string {
  const nombre = (id?: string) => (id === 'johan' || !id ? 'Johan' : participantes.find((p) => p.id === id)?.nombre ?? id);
  const lineas = j.mensajes.map((m) => `${nombre(m.rol === 'gerente' ? 'johan' : m.autorId)}${m.paraId ? ` → ${nombre(m.paraId)}` : ''}: ${m.texto}`);
  let desde = 0;
  let largo = lineas.reduce((n, l) => n + l.length + 1, 0);
  while (largo > maxCaracteres && desde < lineas.length - 1) largo -= lineas[desde++].length + 1;
  const propuestas = propuestasDeJunta(j);
  const supuestos = supuestosDeJunta(j);
  const conversacion = [
    ...(desde ? [`(…se omiten los primeros ${desde} mensajes)`] : []),
    ...lineas.slice(desde),
  ].join('\n');
  return [
    '<junta>',
    `Tema: ${j.tema ?? 'sin tema definido'}.`,
    'Participantes: Johan (Gerente General) y',
    ...participantes.map((p) => `- ${p.nombre}, ${p.cargo} (área ${p.areaId})`),
    '</junta>',
    `<conversacion>\n${conversacion}\n</conversacion>`,
    ...(propuestas.length ? [`<propuestas>\n${propuestas.map((x) => `- ${x.autorId}: ${x.texto}`).join('\n')}\n</propuestas>`] : []),
    ...(supuestos.length ? [`<supuestos>\n${supuestos.map((x) => `- ${x.autorId}: ${x.texto}`).join('\n')}\n</supuestos>`] : []),
    `La junta terminó. Resúmela para el historial de Johan. ${JSON_RESUMEN_JUNTA}`,
  ].join('\n');
}

/**
 * El resumen que se guarda: los participantes salen de la junta (no de la IA) y los aportes solo
 * de sus áreas, uno por área y en el orden de los participantes. El tema de Johan manda.
 */
export function armarResumenJunta(r: Omit<ResumenJuntaIA, 'propuestas' | 'supuestos'> & { supuestos?: SupuestoJunta[] }, j: Junta, participantes: ParticipanteJunta[], fecha: string): ResumenJunta {
  const enJunta = j.participantes.map((id) => participantes.find((p) => p.id === id)).filter((p): p is ParticipanteJunta => !!p);
  const areas = [...new Set(enJunta.map((p) => p.areaId))];
  return {
    tema: j.tema ?? r.tema,
    participantes: enJunta.map(({ id, nombre, areaId }) => ({ id, nombre, areaId })),
    aportes: areas.flatMap((areaId) => {
      const a = r.aportes.find((x) => x.areaId === areaId);
      return a ? [{ areaId, aporte: a.aporte }] : [];
    }),
    acuerdos: r.acuerdos,
    pendientes: r.pendientes,
    ...(elegirSupuestos(j, r.supuestos).length ? { supuestos: elegirSupuestos(j, r.supuestos) } : {}),
    generado: fecha,
  };
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
const lista = (xs: string[]) => (xs.length ? xs.join('; ') : 'ninguno');

/** El resumen queda como memoria de cada participante: tema, acuerdos y pendientes. */
export function memoriasDeJunta(j: Junta, r: ResumenJunta, fecha: string, nuevoId: () => string): Memoria[] {
  const contenido = `Junta del ${fechaCorta(j.inicio)} sobre «${r.tema}». Acuerdos: ${lista(r.acuerdos)}. Pendientes: ${lista(r.pendientes)}.`.slice(0, 400);
  return j.participantes.map((coordinadorId): Memoria => ({ id: nuevoId(), coordinadorId, tipo: 'resumen', contenido, importancia: 3, fecha, origenId: j.id }));
}

/** Las juntas terminadas, de la más reciente a la más antigua, sin la conversación. */
export function historialJuntas(juntas: Junta[]): JuntaEnHistorial[] {
  return juntas
    .filter((j) => j.estado === 'terminada')
    .sort((a, b) => b.inicio.localeCompare(a.inicio))
    .map((j) => ({
      id: j.id,
      ...(j.tema ? { tema: j.tema } : {}),
      inicio: j.inicio,
      ...(j.fin ? { fin: j.fin } : {}),
      duracionMin: j.fin ? Math.max(0, Math.round(horasEntre(j.inicio, j.fin) * 60)) : 0,
      participantes: j.participantes,
      ...(j.resumenEstado ? { resumenEstado: j.resumenEstado } : {}),
    }));
}

// ---------------------------------------------------------------------------------------
// Al terminar: las propuestas y las preguntas para Johan, en una sola tarjeta de la bandeja.
// ---------------------------------------------------------------------------------------

export interface ConsolidadoJunta { items: ItemPropuesta[]; preguntas: PreguntaJohan[]; supuestos?: SupuestoJunta[] }

/** Los supuestos con los que siguieron los participantes, una vez cada uno. */
export function supuestosDeJunta(j: Junta): SupuestoJunta[] {
  const vistos = new Set<string>();
  const supuestos: SupuestoJunta[] = [];
  for (const m of j.mensajes) {
    if (m.rol !== 'coordinador' || !m.autorId) continue;
    for (const texto of extraerMarcas(m.texto).supuestos) {
      const clave = clavePropuesta(m.autorId, texto);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      supuestos.push({ autorId: m.autorId, texto });
    }
  }
  return supuestos;
}

/** Las preguntas que siguen abiertas, con las parecidas juntas (la primera y todos sus autores). */
function preguntasPendientes(mensajes: Mensaje[]): PreguntaJohan[] {
  const pendientes: PreguntaJohan[] = [];
  for (const q of preguntasDeJunta(mensajes).filter((x) => x.estado === 'abierta')) {
    const igual = pendientes.find((p) => preguntaParecida(p.texto, q.texto, 0.5));
    if (igual) { if (!igual.autores!.includes(q.autorId)) igual.autores!.push(q.autorId); continue; }
    pendientes.push({ indice: q.indice, autorId: q.autorId, autores: [q.autorId], texto: q.texto });
  }
  return pendientes;
}

/**
 * Lo que cada participante debe saber de las preguntas para Johan y los supuestos de la junta,
 * para no repetirlas y seguir con supuestos cuando ya hay 2 abiertas.
 */
export function contextoPreguntasJunta(mensajes: Mensaje[], nombreDe: (id: string) => string, personajeId: string): string {
  const preguntas = preguntasDeJunta(mensajes).filter((q) => q.estado !== 'descartada');
  const supuestos = supuestosDeJunta({ mensajes } as Junta);
  if (!preguntas.length && !supuestos.length) return '';
  const abiertas = preguntas.filter((q) => q.estado === 'abierta');
  const respondidas = preguntas.filter((q) => q.estado === 'respondida');
  const ultimaDeJohan = mensajes.map((m) => m.rol).lastIndexOf('gerente');
  const leRespondio = respondidas.some((q) => q.autorId === personajeId && respuestaDePregunta(mensajes, q.indice, q.autorId) === ultimaDeJohan);
  const bloques: string[] = [];
  if (preguntas.length) {
    bloques.push([
      '<preguntas_para_johan>',
      `Abiertas (${abiertas.length} de ${MAX_PREGUNTAS_ABIERTAS}):${abiertas.length ? '' : ' ninguna'}`,
      ...abiertas.map((q) => `- ${nombreDe(q.autorId)}: ${q.texto}`),
      ...(respondidas.length ? ['Respondidas:', ...respondidas.map((q) => {
        const r = respuestaDePregunta(mensajes, q.indice, q.autorId);
        return `- ${nombreDe(q.autorId)}: ${q.texto} → Johan: ${r !== null ? mensajes[r].texto.slice(0, 200) : ''}`;
      })] : []),
      'No repitas ni reformules una pregunta de esta lista.',
      ...(abiertas.length >= MAX_PREGUNTAS_ABIERTAS ? [
        'Ya hay 2 preguntas abiertas: no hagas preguntas para Johan; si te falta un dato, sigue con un SUPUESTO.',
        'Excepción: lo que solo Johan decide (montos y presupuesto, gastos, fechas comprometidas con clientes, alcance y qué clientes o personas participan) nunca se supone; si lo necesitas, pregúntalo.',
      ] : []),
      ...(leRespondio ? ['Johan respondió tu pregunta: contesta sin abrir otra, salvo que su respuesta cree un bloqueo nuevo.'] : []),
      '</preguntas_para_johan>',
    ].join('\n'));
  }
  if (supuestos.length) bloques.push(['<supuestos>', ...supuestos.map((s) => `- ${nombreDe(s.autorId)}: ${s.texto}`), '</supuestos>'].join('\n'));
  return bloques.join('\n');
}

/** Las propuestas que dejaron los participantes (turnos y respuestas de aclaración), una vez cada una. */
export function propuestasDeJunta(j: Junta): { autorId: string; texto: string }[] {
  const vistas = new Set<string>();
  const propuestas: { autorId: string; texto: string }[] = [];
  for (const m of j.mensajes) {
    if (m.rol !== 'coordinador' || !m.autorId) continue;
    for (const texto of extraerMarcas(m.texto).propuestas) {
      const clave = clavePropuesta(m.autorId, texto);
      if (vistas.has(clave)) continue;
      vistas.add(clave);
      propuestas.push({ autorId: m.autorId, texto });
    }
  }
  return propuestas;
}

/**
 * Lo que va en la tarjeta. Con la fusión de Haiku, las parecidas quedan en una (solo con autores que
 * de verdad propusieron); si la fusión deja fuera a alguien o no hay fusión, una por propuesta.
 * Las preguntas para Johan que no respondió quedan pendientes.
 */
/**
 * Los supuestos que se muestran: los resumidos por Haiku (una línea cada uno) si cubren a todos los
 * que supusieron y solo a ellos; si no, los originales.
 */
export function elegirSupuestos(j: Junta, resumidos: SupuestoJunta[] | null | undefined): SupuestoJunta[] {
  const originales = supuestosDeJunta(j);
  const autores = new Set(originales.map((s) => s.autorId));
  const validos = (resumidos ?? []).filter((s) => autores.has(s.autorId));
  return validos.length && [...autores].every((a) => validos.some((s) => s.autorId === a)) ? validos : originales;
}

export function consolidarJunta(
  j: Junta, fusion: ResumenJuntaIA['propuestas'] | null, nuevoId: () => string, supuestosResumidos?: SupuestoJunta[] | null,
): ConsolidadoJunta {
  const crudas = propuestasDeJunta(j);
  const proponentes = new Set(crudas.map((p) => p.autorId));
  const fusionadas = (fusion ?? [])
    .map((f) => ({ texto: f.texto, autores: [...new Set(f.autores)].filter((a) => proponentes.has(a)), matices: f.matices.filter((m) => proponentes.has(m.personajeId)) }))
    .filter((f) => f.autores.length);
  const cubre = fusionadas.length > 0 && [...proponentes].every((a) => fusionadas.some((f) => f.autores.includes(a)));
  const base = cubre ? fusionadas : crudas.map((p) => ({ texto: p.texto, autores: [p.autorId], matices: [] }));
  const supuestos = elegirSupuestos(j, supuestosResumidos);
  return {
    items: base.map((x): ItemPropuesta => ({ id: nuevoId(), ...x, estado: 'pendiente' })),
    preguntas: preguntasPendientes(j.mensajes),
    ...(supuestos.length ? { supuestos } : {}),
  };
}

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** "Propuestas de la junta «tema»": una sola decisión de Gerencia, o ninguna si no quedó nada. */
export function decisionDeJunta(j: Junta, c: ConsolidadoJunta, id: string, ahora: string): Decision | null {
  if (!c.items.length && !c.preguntas.length) return null;
  const partes = [
    ...(c.items.length ? [cuenta(c.items.length, 'propuesta', 'propuestas')] : []),
    ...(c.preguntas.length ? [cuenta(c.preguntas.length, 'pregunta pendiente de tu respuesta', 'preguntas pendientes de tu respuesta')] : []),
  ];
  return {
    id, tipo: 'propuesta', estado: 'pendiente', prioridad: 'media', creada: ahora, areaOrigenId: 'gerencia',
    titulo: j.tema ? `Propuestas de la junta «${j.tema}»` : 'Propuestas de la junta',
    contexto: `${partes.join(' y ')}.`,
    opciones: [
      { id: 'archivar', texto: 'Archivar todas', accion: 'archivar' },
      ...c.items.flatMap((i) => [
        { id: `item:${i.id}:peticion`, texto: 'A petición', accion: 'crear_peticion' as const },
        { id: `item:${i.id}:archivar`, texto: 'Archivar', accion: 'archivar' as const },
      ]),
    ],
    origen: { tipo: 'junta', id: j.id },
    items: c.items,
    preguntas: c.preguntas,
    ...(c.supuestos?.length ? { supuestos: c.supuestos } : {}),
  };
}

/** El único hito de Actividad al terminar una junta. */
export function hitoJunta(j: Junta, c: ConsolidadoJunta): string {
  const partes = [
    ...(c.items.length ? [cuenta(c.items.length, 'propuesta', 'propuestas')] : []),
    ...(c.preguntas.length ? [cuenta(c.preguntas.length, 'pregunta pendiente', 'preguntas pendientes')] : []),
  ];
  return `Junta terminada${j.tema ? ` «${j.tema}»` : ''}: ${partes.length ? partes.join(' y ') : 'sin propuestas ni preguntas pendientes'}.`;
}

// ---------------------------------------------------------------------------------------
// Historial de un turno de junta: con su propio tope (data/modelos.json, junta.historialMaxTokens).
// ---------------------------------------------------------------------------------------

/** Las primeras `n` frases del cuerpo de un mensaje (sin sus líneas de PROPUESTA, SUPUESTO o PREGUNTA). */
function primerasFrases(texto: string, n: number): string {
  const cuerpo = extraerMarcas(texto).cuerpo.replace(/\s+/g, ' ').trim();
  const frases = cuerpo.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g) ?? [cuerpo];
  return frases.slice(0, n).join('').trim();
}

/**
 * El historial que recibe un participante en su turno, sin IA y dentro de `maxTokens`:
 * - el último mensaje de Johan, completo;
 * - las respuestas de la ronda en curso, completas si caben; si no, sus 2 primeras frases;
 * - de las rondas anteriores, la primera frase de cada mensaje, de lo más reciente hacia atrás,
 *   hasta llenar el tope;
 * - lo dirigido a ese participante (una mención o la respuesta a su pregunta) va completo.
 */
export function historialJunta(mensajes: Mensaje[], paraId: string, nombreDe: (id: string) => string, maxTokens: number): string {
  const max = caracteresDe(maxTokens);
  const linea = (m: Mensaje, texto: string) => `${nombreDe(m.rol === 'gerente' ? 'johan' : m.autorId ?? '')}${m.paraId ? ` → ${nombreDe(m.paraId)}` : ''}: ${texto}`;
  const suyas = new Set(preguntasDeJunta(mensajes).filter((q) => q.autorId === paraId).map((q) => q.indice));
  const dirigido = (m: Mensaje) => m.rol === 'gerente' && (!!m.menciones?.includes(paraId) || (m.respondeA !== undefined && suyas.has(m.respondeA)));
  const elegidas = new Map<number, string>();
  let usados = 0;
  const poner = (i: number, texto: string) => { const l = linea(mensajes[i], texto); elegidas.set(i, l); usados += l.length + 1; };

  const ultimo = mensajes.map((m) => m.rol).lastIndexOf('gerente');
  if (ultimo >= 0) poner(ultimo, mensajes[ultimo].texto);
  const ronda = mensajes.map((_, i) => i).filter((i) => i > ultimo);
  const completa = ronda.reduce((n, i) => n + linea(mensajes[i], mensajes[i].texto).length + 1, 0);
  const cabe = usados + completa <= max;
  for (const i of ronda) poner(i, cabe || dirigido(mensajes[i]) ? mensajes[i].texto : primerasFrases(mensajes[i].texto, 2));

  for (let i = ultimo - 1; i >= 0; i--) {
    const m = mensajes[i];
    const l = linea(m, dirigido(m) ? m.texto : primerasFrases(m.texto, 1));
    if (usados + l.length + 1 > max) continue;
    elegidas.set(i, l);
    usados += l.length + 1;
  }
  return [...elegidas.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => l).join('\n');
}
