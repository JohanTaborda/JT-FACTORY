// Juntas (secciones "Panel de la junta" e "Historial de juntas"): el pedido del resumen que
// Haiku genera al terminar, cómo se arma y se guarda como memoria, y el historial de Johan.
import type { AreaId, Decision, ItemPropuesta, Junta, JuntaEnHistorial, Memoria, PreguntaJohan, ResumenJunta, ResumenJuntaIA } from '@jt/shared';
import { horasEntre } from '@jt/shared';

export interface ParticipanteJunta {
  id: string;
  nombre: string;
  cargo: string;
  areaId: AreaId;
}

const JSON_RESUMEN_JUNTA = 'Responde solo con un objeto JSON, sin texto antes ni después: '
  + '{"tema": "el tema en una frase", "aportes": [{"areaId": "id del área", "aporte": "lo que aportó esa área, en una o dos frases"}], '
  + '"acuerdos": ["acuerdo concreto"], "pendientes": ["decisión que quedó pendiente"]}. '
  + 'Un aporte por área que habló, con el id de área de la lista. Usa solo lo que está en la conversación; si no hubo acuerdos o pendientes, deja la lista vacía.';

/** El pedido a Haiku: tema, participantes con su área y la conversación (lo más reciente, si no cabe). */
export function pedidoResumenJunta(j: Junta, participantes: ParticipanteJunta[], maxCaracteres: number): string {
  const nombre = (id?: string) => (id === 'johan' || !id ? 'Johan' : participantes.find((p) => p.id === id)?.nombre ?? id);
  const lineas = j.mensajes.map((m) => `${nombre(m.rol === 'gerente' ? 'johan' : m.autorId)}${m.paraId ? ` → ${nombre(m.paraId)}` : ''}: ${m.texto}`);
  let desde = 0;
  let largo = lineas.reduce((n, l) => n + l.length + 1, 0);
  while (largo > maxCaracteres && desde < lineas.length - 1) largo -= lineas[desde++].length + 1;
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

// --- Pendiente de implementar (TDD): propuestas y preguntas de la junta al terminar. ---
export interface ConsolidadoJunta { items: ItemPropuesta[]; preguntas: PreguntaJohan[] }
export function propuestasDeJunta(j: Junta): { autorId: string; texto: string }[] { void j; return []; }
export function consolidarJunta(j: Junta, fusion: ResumenJuntaIA['propuestas'] | null, nuevoId: () => string): ConsolidadoJunta {
  void j; void fusion; void nuevoId; return { items: [], preguntas: [] };
}
export function decisionDeJunta(j: Junta, c: ConsolidadoJunta, id: string, ahora: string): Decision | null { void j; void c; void id; void ahora; return null; }
export function hitoJunta(j: Junta, c: ConsolidadoJunta): string { void j; void c; return ''; }
