// Formatos de texto compartidos por los paneles.
import type { Corrida, EstadoDecision, EstadoPersonaje, PullRequest, TipoDecision } from '@jt/shared';

export const ESTADO_CORRIDA: Record<Corrida['estado'], { texto: string; clase: string }> = {
  en_cola: { texto: 'En cola', clase: 'bg-white/12 text-neutral-200' },
  en_curso: { texto: 'En curso', clase: 'bg-sky-500/80 text-white' },
  esperando_aprobacion: { texto: 'Espera a Johan', clase: 'bg-amber-400 text-neutral-900' },
  terminada: { texto: 'Entregada', clase: 'bg-emerald-500/80 text-white' },
  fallida: { texto: 'Fallida', clase: 'bg-red-500/80 text-white' },
  cancelada: { texto: 'Cancelada', clase: 'bg-white/10 text-neutral-400' },
};

export const TIPO_DECISION: Record<TipoDecision, string> = {
  preguntas_brief: 'Preguntas del brief', aprobar_spec: 'Aprobar spec', revisar_pr: 'Revisar PR', hallazgo: 'Hallazgo',
  aprobar_campana: 'Aprobar campaña', reintentos_agotados: 'Reintentos agotados', propuesta: 'Propuesta', alerta: 'Alerta',
};

export const ESTADO_PR: Record<PullRequest['estado'], string> = {
  abierto: 'Por revisar', cambios: 'Cambios pedidos', fusionado: 'Fusionado', cerrado: 'Cerrado',
};

export const CI: Record<PullRequest['ci'], { texto: string; clase: string }> = {
  verde: { texto: 'CI en verde', clase: 'bg-emerald-500/80 text-white' },
  rojo: { texto: 'CI en rojo', clase: 'bg-red-500/85 text-white' },
  pendiente: { texto: 'CI corriendo', clase: 'bg-amber-400 text-neutral-900' },
  sin_ci: { texto: 'Sin CI', clase: 'bg-white/15 text-neutral-200' },
};

export const ESTADO_PERSONAJE: Record<EstadoPersonaje, { texto: string; color: string }> = {
  trabajando: { texto: 'Trabajando', color: 'bg-emerald-400' },
  en_transito: { texto: 'En camino', color: 'bg-sky-400' },
  entregando: { texto: 'Entregando', color: 'bg-sky-300' },
  esperando: { texto: 'Espera a Johan', color: 'bg-amber-400' },
  bloqueado: { texto: 'Bloqueado', color: 'bg-red-500' },
  inactivo: { texto: 'Libre', color: 'bg-neutral-400' },
  en_junta: { texto: 'En junta', color: 'bg-violet-400' },
};

/** "Lunes 20 oct" a partir de una fecha AAAA-MM-DD…, sin depender de la zona del navegador. */
export function fechaCorta(fecha: string) {
  const d = new Date(fecha.slice(0, 10) + 'T12:00Z');
  return d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replaceAll('.', '');
}

/** "lun, 18 de ene de 2027": con el año, para fechas lejanas como el vencimiento de un token. */
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fechaConAnio(fecha: string) {
  const d = new Date(fecha.slice(0, 10) + 'T12:00Z');
  return `${DIAS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

const ddmmaaaa = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** El día anterior a otro (AAAA-MM-DD). */
const diaAnterior = (dia: string) => new Date(Date.parse(dia + 'T12:00Z') - 86_400_000).toISOString().slice(0, 10);

/** Separador de un día (hora de Bogotá): "Hoy · 22/10/2026", "Ayer · 21/10/2026" o "20/10/2026". */
export function etiquetaDia(fecha: string, hoy: string) {
  const dia = fecha.slice(0, 10);
  if (dia === hoy.slice(0, 10)) return `Hoy · ${ddmmaaaa(dia)}`;
  if (dia === diaAnterior(hoy.slice(0, 10))) return `Ayer · ${ddmmaaaa(dia)}`;
  return ddmmaaaa(dia);
}

/** Agrupa líneas ya ordenadas por día, respetando su orden. */
export function agruparPorDia<T>(items: T[], fechaDe: (x: T) => string | undefined): { dia: string; items: T[] }[] {
  const grupos: { dia: string; items: T[] }[] = [];
  for (const x of items) {
    const dia = (fechaDe(x) ?? '').slice(0, 10);
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.dia === dia) ultimo.items.push(x);
    else grupos.push({ dia, items: [x] });
  }
  return grupos;
}

/** El texto con el que Johan corrige un supuesto (en la junta, solo responde esa persona). */
export const textoCorregir = (nombre: string, supuesto: string) => `@${nombre} sobre tu supuesto «${supuesto.replace(/\.$/, '')}»: `;

/** Cómo salió una decisión de la bandeja (Historial): resuelta o archivada por Johan, o cerrada por un evento real. */
export const ESTADO_DECISION: Record<Exclude<EstadoDecision, 'pendiente'>, { texto: string; clase: string }> = {
  resuelta: { texto: 'Resuelta', clase: 'bg-emerald-500/80 text-white' },
  archivada: { texto: 'Archivada', clase: 'bg-white/12 text-neutral-300' },
  cerrada: { texto: 'Cerrada', clase: 'bg-sky-500/70 text-white' },
};
