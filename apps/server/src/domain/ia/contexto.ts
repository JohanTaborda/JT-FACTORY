// Contexto real de cada llamada (plantilla de contexto del documento): métricas de la barra, lo
// del área, lo que el personaje hizo en las corridas, memorias y decisiones recientes de Johan. Lo
// que la fábrica no sabe se dice como "sin dato"; nunca se inventa ni se habla de fases del
// proyecto. Respeta los presupuestos de tokens.
import type { AreaId, Decision, FuentesPendientes, Memoria, Metricas, PresupuestoTokens, PullRequest } from '@jt/shared';
import { horasEntre } from '@jt/shared';
import { porRevisar } from '../office/metrics';
import { caracteresDe, estimarTokens } from './prompt';

export interface DatosContexto {
  ahora: string;
  metricas: Metricas;
  /** Contadores sin fuente todavía, con la fase en que se conectan. */
  pendientes: FuentesPendientes;
  areaId: AreaId;
  /** Lo del área, una línea por elemento (ver lineasDelArea). */
  lineasArea: string[];
  /** <tu_trabajo>: las corridas del personaje y su área (ver lineasTrabajo). */
  trabajo?: string[];
  /** Memorias ya seleccionadas (ver seleccionarMemorias). */
  memorias: Memoria[];
  /** Todas las decisiones: aquí se eligen las 3 últimas de Johan que afectan al área. */
  decisiones: Decision[];
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = MESES.map((m) => m.slice(0, 3));

/** "martes 20 de octubre, 10:00" a partir de una fecha de Bogotá. */
function fechaLarga(fecha: string) {
  const d = new Date(fecha.slice(0, 10) + 'T12:00Z');
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}, ${fecha.slice(11, 16)}`;
}
/** "20 oct" */
const fechaCorta = (fecha: string) => `${Number(fecha.slice(8, 10))} ${MESES_CORTOS[Number(fecha.slice(5, 7)) - 1]}`;

const sinDato = (motivo: string) => `sin dato (${motivo})`;

/** Las líneas de <fabrica>: lo que tiene fuente con su valor; lo que no, "sin dato". */
function lineasFabrica({ ahora, metricas: m, pendientes: p }: DatosContexto): string[] {
  const curso = p.curso ? sinDato('los carriles no están conectados') : `${m.corridasEnCurso} (${m.corridasEnCola} en cola)`;
  const errores = p.errores ? sinDato('Sentry todavía no está conectado') : `${m.erroresProduccion} (${m.usuariosAfectados24h} usuarios en 24 h)`;
  const hallazgos = p.hallazgos ? sinDato('Auditoría todavía no está conectada') : `${m.hallazgosAbiertos} (${m.hallazgosCriticos} críticos)`;
  const uso = p.uso ? sinDato('el consumo no está conectado') : `${Math.round(m.usoPlanSemana)} % del tope semanal de la fábrica`;
  return [
    `Hora: ${fechaLarga(ahora)}. En curso: ${curso}.`,
    `PRs por revisar: ${m.prsPorRevisar}. Entregado esta semana: ${m.entregadoSemana}.`,
    `Errores en producción: ${errores}.`,
    `Hallazgos abiertos: ${hallazgos}. Uso del plan: ${uso}.`,
  ];
}

/** Las 3 últimas decisiones de Johan (resueltas o archivadas por él) que afectan al área. */
function lineasDecisiones(decisiones: Decision[], areaId: AreaId): string[] {
  const propias = decisiones
    .filter((d) => (d.estado === 'resuelta' || d.estado === 'archivada') && (areaId === 'gerencia' || d.areaOrigenId === areaId))
    .sort((a, b) => (b.resueltaEn ?? '').localeCompare(a.resueltaEn ?? ''))
    .slice(0, 3);
  if (!propias.length) return ['- Sin decisiones recientes de Johan en tu área.'];
  return propias.map((d) => {
    const opcion = d.opciones.find((o) => o.id === d.eleccion)?.texto ?? d.eleccion ?? d.estado;
    return `- ${fechaCorta(d.resueltaEn ?? d.creada)}: «${d.titulo}» → ${opcion}.`;
  });
}

/** Recorta una lista de líneas a un máximo de caracteres, avisando cuántas quedaron fuera. */
function recortar(lineas: string[], maxCaracteres: number): string[] {
  const salida: string[] = [];
  let usados = 0;
  for (let i = 0; i < lineas.length; i++) {
    const resto = lineas.length - i - 1;
    const aviso = resto ? `- (y ${resto} más)` : '';
    if (usados + lineas[i].length + 1 + aviso.length > maxCaracteres && salida.length) {
      salida.push(`- (y ${lineas.length - i} más)`);
      return salida;
    }
    salida.push(lineas[i]);
    usados += lineas[i].length + 1;
  }
  return salida;
}

const bloque = (nombre: string, lineas: string[]) => `<${nombre}>\n${lineas.join('\n')}\n</${nombre}>`;

export function armarContexto(datos: DatosContexto, p: PresupuestoTokens): string {
  const fabrica = lineasFabrica(datos);
  const decisiones = lineasDecisiones(datos.decisiones, datos.areaId);
  // El resumen de la fábrica (métricas, área y decisiones) comparte su presupuesto; lo que se
  // recorta es el área, que es lo que más puede crecer.
  const fijo = estimarTokens(bloque('fabrica', fabrica) + bloque('tu_area', []) + bloque('decisiones_recientes', decisiones));
  const area = recortar(datos.lineasArea.length ? datos.lineasArea : ['- Sin datos del área.'], caracteresDe(Math.max(0, p.fabrica - fijo)) - 8);

  // Memorias: hasta maxMemorias y dentro de su presupuesto; cada una en una línea.
  const memorias: string[] = [];
  let caracteres = 0;
  for (const m of datos.memorias.slice(0, p.maxMemorias)) {
    const linea = `- ${fechaCorta(m.fecha)}: ${m.contenido.replace(/\s+/g, ' ').trim()}`;
    const disponible = caracteresDe(p.memorias) - 30 - caracteres;
    if (disponible <= 20) break;
    const recortada = linea.length > disponible ? linea.slice(0, disponible - 1) + '…' : linea;
    memorias.push(recortada);
    caracteres += recortada.length + 1;
  }

  const trabajo = recortar(datos.trabajo?.length ? datos.trabajo : ['- Tu área no ha trabajado en corridas todavía.'], caracteresDe(p.trabajo ?? 1500) - 30);

  return [
    bloque('fabrica', fabrica),
    bloque('tu_area', area),
    bloque('tu_trabajo', trabajo),
    bloque('memorias', memorias.length ? memorias : ['- Sin memorias todavía.']),
    bloque('decisiones_recientes', decisiones),
  ].join('\n');
}

/**
 * Lo del área en el contexto, con datos reales: las corridas de ahora (ver lineasCorridasActivas),
 * los PRs abiertos para DevSecOps (ellos abren y despliegan los PRs) y la bandeja para Gerencia.
 */
export function lineasDelArea(areaId: AreaId, { prs, decisiones, ahora, corridas = [] }: { prs: PullRequest[]; decisiones: Decision[]; ahora: string; corridas?: string[] }): string[] {
  const lineas = [...corridas];
  if (areaId === 'devsecops') {
    const abiertos = porRevisar(prs).sort((a, b) => a.abierto.localeCompare(b.abierto));
    if (!abiertos.length) lineas.push('- No hay PRs abiertos.');
    const ci = { verde: 'CI en verde', rojo: 'CI en rojo', pendiente: 'CI corriendo', sin_ci: 'sin CI' } as const;
    for (const pr of abiertos) {
      const dias = Math.floor(horasEntre(pr.abierto, ahora) / 24);
      lineas.push(`- PR #${pr.numero} en ${pr.repo}: «${pr.titulo}», abierto hace ${dias === 1 ? '1 día' : `${dias} días`}, ${ci[pr.ci]}.`);
    }
  }
  if (areaId === 'gerencia') {
    const pendientes = decisiones.filter((d) => d.estado === 'pendiente');
    const urgentes = pendientes.filter((d) => d.prioridad === 'urgente').length;
    lineas.push(`- Bandeja: ${pendientes.length} decisiones esperan a Johan${urgentes ? ` (${urgentes} urgente${urgentes > 1 ? 's' : ''})` : ''}.`);
    for (const d of pendientes.slice(0, 5)) lineas.push(`- ${d.prioridad}: ${d.titulo}`);
  }
  return lineas;
}
