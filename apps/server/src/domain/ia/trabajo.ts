// Lo que los personajes recuerdan de su trabajo en las corridas: todo sale del registro real de cada
// corrida (quién hizo cada paso y su resumen, la spec, el diseño, el plan y el PR). <tu_trabajo> va
// en cada conversación; el detalle completo de una corrida lo pide la IA con consultar_corrida.
import type { AreaId, CarrilId, Corrida, Peticion, RegistroPaso } from '@jt/shared';
import { tipoDePaso, type TipoPaso } from '../carriles/pasos';

export interface DatosTrabajo {
  areaId: AreaId;
  corridas: Corrida[];
  peticiones: Record<string, Peticion | undefined>;
  areaDe: (agenteId: string) => AreaId | undefined;
  nombreDe: (id: string) => string;
}

export type ParteCorrida = 'resumen' | 'brief' | 'spec' | 'diseno' | 'plan' | 'pr';
export const PARTES_CORRIDA: ParteCorrida[] = ['resumen', 'brief', 'spec', 'diseno', 'plan', 'pr'];

const CARRILES: Record<CarrilId, string> = { nueva_funcion: 'Nueva función', ajuste: 'Ajuste', correccion: 'Corrección', investigar: 'Investigar', campana: 'Campaña' };
const ESTADOS: Record<Corrida['estado'], string> = {
  en_cola: 'en cola', en_curso: 'en curso', esperando_aprobacion: 'espera a Johan', terminada: 'terminada', fallida: 'fallida', cancelada: 'cancelada',
};
const TIPOS: Record<TipoPaso, string> = {
  brief: 'brief', spec: 'spec', diseno: 'diseño', aprobacion: 'aprobación', pruebas: 'pruebas', plan: 'plan técnico', impl: 'desarrollo',
  revision: 'revisión de código', suite: 'suite', seguridad: 'seguridad', pr: 'PR', fusion: 'fusión', aporte: 'aporte',
};
const RESULTADOS: Record<RegistroPaso['resultado'], string> = { ok: 'listo', rechazado: 'rechazado', fallo: 'falló', omitido: 'omitido' };
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MAX_CORRIDAS = 10;
const MAX_DETALLE = 12000;

const corto = (t: string, max: number) => {
  const limpio = t.replace(/\s+/g, ' ').trim();
  return limpio.length > max ? `${limpio.slice(0, max - 1)}…` : limpio;
};
const fecha = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
const tipo = (r: RegistroPaso) => TIPOS[tipoDePaso({ id: r.pasoId })];
const activa = (c: Corrida) => c.estado === 'en_curso' || c.estado === 'en_cola' || c.estado === 'esperando_aprobacion';

function encabezado(c: Corrida, d: Pick<DatosTrabajo, 'peticiones'>) {
  const pr = c.prNumero ? ` (PR #${c.prNumero})` : '';
  const pedido = d.peticiones[c.peticionId ?? '']?.texto;
  return `- ${c.id} · ${CARRILES[c.carrilId]} · ${c.repo ?? 'sin repositorio'} · ${ESTADOS[c.estado]}${pr} · ${fecha(c.inicio)}${pedido ? `: «${corto(pedido, 120)}»` : ''}`;
}

/** ¿El área trabajó en la corrida? Gerencia (Juan, asistente de Johan) las sigue todas. */
const tocaArea = (c: Corrida, d: DatosTrabajo) => d.areaId === 'gerencia' || (c.registro ?? []).some((r) => d.areaDe(r.agenteId) === d.areaId);

/** <tu_trabajo>: las corridas del área, de la más reciente a la más vieja, con lo que hizo cada uno. */
export function lineasTrabajo(d: DatosTrabajo): string[] {
  const propias = d.corridas.filter((c) => tocaArea(c, d)).sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, MAX_CORRIDAS);
  if (!propias.length) return ['- Tu área no ha trabajado en corridas todavía.'];
  return propias.flatMap((c) => [
    encabezado(c, d),
    ...(c.registro ?? []).filter((r) => d.areaDe(r.agenteId) === d.areaId)
      .map((r) => `  · ${d.nombreDe(r.agenteId)}, ${tipo(r)} (${RESULTADOS[r.resultado]}): ${corto(r.resumen, 220)}`),
  ]);
}

/** Para <tu_area>: cuántas corridas hay ahora y cuáles tocan el área. */
export function lineasCorridasActivas(d: DatosTrabajo): string[] {
  const activas = d.corridas.filter(activa);
  const n = (e: Corrida['estado']) => activas.filter((c) => c.estado === e).length;
  if (!activas.length) return ['- Corridas en la fábrica ahora: ninguna en curso ni en cola.'];
  return [
    `- Corridas en la fábrica ahora: ${n('en_curso')} en curso, ${n('en_cola')} en cola, ${n('esperando_aprobacion')} esperan a Johan.`,
    ...activas.filter((c) => tocaArea(c, d)).map((c) => {
      const ultimo = c.registro?.at(-1);
      const espera = c.motivoEspera ? ` (${corto(c.motivoEspera, 100)})` : '';
      return `- ${c.id} · ${CARRILES[c.carrilId]} · ${c.repo ?? 'sin repositorio'} · ${ESTADOS[c.estado]}${espera}${ultimo ? `; último paso: ${d.nombreDe(ultimo.agenteId)}, ${tipo(ultimo)}` : ''}.`;
    }),
  ];
}

/** El detalle de una corrida para la herramienta consultar_corrida (solo lectura). */
export function detalleCorrida(c: Corrida, p: Peticion | undefined, parte: ParteCorrida, nombreDe: (id: string) => string): string {
  const cabeza = [
    `Corrida ${c.id} · ${CARRILES[c.carrilId]} · ${c.repo ?? 'sin repositorio'} · ${ESTADOS[c.estado]}`,
    `Inicio: ${c.inicio}${c.fin ? ` · fin: ${c.fin}` : ''} · tokens: ${c.tokens}${c.rama ? ` · rama: ${c.rama}` : ''}`,
    c.prNumero ? `PR #${c.prNumero}${c.prUrl ? `: ${c.prUrl}` : ''}` : '',
  ].filter(Boolean);
  let cuerpo: string[];
  switch (parte) {
    case 'resumen':
      cuerpo = [
        `Pedido de Johan: ${p?.texto ?? 'sin pedido guardado'}`,
        'Pasos:',
        ...(c.registro ?? []).map((r) => {
          const extra = [r.archivos.length ? ` Archivos: ${r.archivos.slice(0, 15).join(', ')}.` : '', r.commit ? ` Commit ${r.commit}.` : '', r.aporte ? ` Aporte: ${r.aporte}` : ''].join('');
          return `- ${nombreDe(r.agenteId)}, ${tipo(r)} (${RESULTADOS[r.resultado]}): ${r.resumen}${extra}`;
        }),
        c.error ? `Último error: ${c.error}` : '',
      ];
      break;
    case 'brief':
      cuerpo = p?.brief ? [p.brief.prompt, ...(p.brief.respuestas?.length ? ['Respuestas de Johan:', ...p.brief.respuestas] : [])] : ['Esta corrida no tiene brief guardado.'];
      break;
    case 'spec':
      cuerpo = [c.spec ?? 'Esta corrida no tiene spec.'];
      break;
    case 'diseno':
      cuerpo = [c.diseno ?? 'Esta corrida no tiene diseño.', ...(c.pantallas?.length ? [`Pantallas: ${c.pantallas.map((x) => x.titulo).join(', ')}`] : [])];
      break;
    case 'plan':
      cuerpo = [c.plan ?? 'Esta corrida no tiene plan técnico.', ...(c.especialistas?.length ? [`Especialistas: ${c.especialistas.map(nombreDe).join(', ')}`] : [])];
      break;
    case 'pr':
      cuerpo = c.prBorrador ? [`Título: ${c.prBorrador.titulo}`, c.prBorrador.cuerpo] : [c.prNumero ? 'El PR existe, pero su descripción no está guardada.' : 'Esta corrida no tiene PR.'];
      break;
  }
  const texto = [...cabeza, '', ...cuerpo.filter(Boolean)].join('\n');
  return texto.length > MAX_DETALLE ? `${texto.slice(0, MAX_DETALLE - 13)}… (recortado)` : texto;
}
