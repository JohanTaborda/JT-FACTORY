// Juntas (secciones "Panel de la junta" e "Historial de juntas"): el pedido del resumen que
// Haiku genera al terminar, cómo se arma y se guarda como memoria, y el historial de Johan.
import type { AreaId, Decision, ItemPropuesta, Junta, JuntaEnHistorial, Memoria, PreguntaJohan, ResumenJunta, ResumenJuntaIA } from '@jt/shared';
import { extraerMarcas, horasEntre, preguntasDeJunta } from '@jt/shared';
import { clavePropuesta } from './propuestas';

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
  + 'con las de la lista de propuestas: fusiona las parecidas en una sola, con todos sus autores, y anota el matiz que aportó cada uno; no inventes propuestas (lista vacía si no hay).';

/** El pedido a Haiku: tema, participantes con su área y la conversación (lo más reciente, si no cabe). */
export function pedidoResumenJunta(j: Junta, participantes: ParticipanteJunta[], maxCaracteres: number): string {
  const nombre = (id?: string) => (id === 'johan' || !id ? 'Johan' : participantes.find((p) => p.id === id)?.nombre ?? id);
  const lineas = j.mensajes.map((m) => `${nombre(m.rol === 'gerente' ? 'johan' : m.autorId)}${m.paraId ? ` → ${nombre(m.paraId)}` : ''}: ${m.texto}`);
  let desde = 0;
  let largo = lineas.reduce((n, l) => n + l.length + 1, 0);
  while (largo > maxCaracteres && desde < lineas.length - 1) largo -= lineas[desde++].length + 1;
  const propuestas = propuestasDeJunta(j);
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
    `La junta terminó. Resúmela para el historial de Johan. ${JSON_RESUMEN_JUNTA}`,
  ].join('\n');
}

/**
 * El resumen que se guarda: los participantes salen de la junta (no de la IA) y los aportes solo
 * de sus áreas, uno por área y en el orden de los participantes. El tema de Johan manda.
 */
export function armarResumenJunta(r: Omit<ResumenJuntaIA, 'propuestas'>, j: Junta, participantes: ParticipanteJunta[], fecha: string): ResumenJunta {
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

export interface ConsolidadoJunta { items: ItemPropuesta[]; preguntas: PreguntaJohan[] }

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
export function consolidarJunta(j: Junta, fusion: ResumenJuntaIA['propuestas'] | null, nuevoId: () => string): ConsolidadoJunta {
  const crudas = propuestasDeJunta(j);
  const proponentes = new Set(crudas.map((p) => p.autorId));
  const fusionadas = (fusion ?? [])
    .map((f) => ({ texto: f.texto, autores: [...new Set(f.autores)].filter((a) => proponentes.has(a)), matices: f.matices.filter((m) => proponentes.has(m.personajeId)) }))
    .filter((f) => f.autores.length);
  const cubre = fusionadas.length > 0 && [...proponentes].every((a) => fusionadas.some((f) => f.autores.includes(a)));
  const base = cubre ? fusionadas : crudas.map((p) => ({ texto: p.texto, autores: [p.autorId], matices: [] }));
  return {
    items: base.map((x): ItemPropuesta => ({ id: nuevoId(), ...x, estado: 'pendiente' })),
    preguntas: preguntasDeJunta(j.mensajes).filter((q) => !q.respondida).map(({ indice, autorId, texto }) => ({ indice, autorId, texto })),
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
