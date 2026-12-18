// Dibujos especiales de algunas pizarras y pantallas (sección "Decoración por área"): kanban de
// Producto y Diseño, de Calidad y de RevOps a partir de las corridas, diagrama de arquitectura,
// ritmo de entregas y costos de la fábrica. Todo sale de datos reales (en la Etapa A, de ejemplo).
import type { Corrida, EstadoVistaPrevia, Hallazgo, Peticion, ProyectoLocal, PullRequest, SemanaEntregas } from '@jt/shared';
import { ahora, lunesDe, nombreDeRepo } from '@jt/shared';
import { nombrePaso, numeroCorrida, pasoDe, rutaDe } from '@/carriles';
import { recortar, rectRedondo, textoAjustado } from './lienzo';

type Ctx = CanvasRenderingContext2D;

export interface Columna { nombre: string; color: string; notas: { texto: string; detalle?: string }[] }

/** Kanban en una pizarra blanca: columnas con notas adhesivas. */
export function dibujarKanban(ctx: Ctx, w: number, h: number, titulo: string, columnas: Columna[]) {
  ctx.fillStyle = '#fbfbf8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2b2e33';
  textoAjustado(ctx, titulo, 24, 56, w - 48, 700, 40);
  const anchoCol = (w - 24 * (columnas.length + 1)) / columnas.length;
  columnas.forEach((col, i) => {
    const x = 24 + i * (anchoCol + 24);
    ctx.fillStyle = '#9ca3af';
    ctx.font = '700 24px Inter, sans-serif';
    ctx.fillText(recortar(ctx, col.nombre.toUpperCase(), anchoCol), x, 96);
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(x, 106, anchoCol, 3);
    if (i > 0) { ctx.fillStyle = '#e5e7eb'; ctx.fillRect(x - 13, 80, 2, h - 100); }
    col.notas.slice(0, 4).forEach((n, j) => {
      const y = 122 + j * 106;
      if (y + 96 > h) return;
      ctx.fillStyle = col.color;
      ctx.fillRect(x, y, anchoCol, 94);
      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      ctx.fillRect(x, y + 86, anchoCol, 8);
      ctx.fillStyle = '#2b2b2b';
      ctx.font = '600 24px Inter, sans-serif';
      ctx.fillText(recortar(ctx, n.texto, anchoCol - 20), x + 10, y + 36);
      if (n.detalle) {
        ctx.fillStyle = '#4b5563';
        ctx.font = '500 21px Inter, sans-serif';
        ctx.fillText(recortar(ctx, n.detalle, anchoCol - 20), x + 10, y + 70);
      }
    });
  });
}

export interface DatosCorridas { corridas: Corrida[]; peticiones: Peticion[]; hallazgos: Hallazgo[] }

export const tituloCorrida = (c: Corrida, d: DatosCorridas) =>
  `${numeroCorrida(c.id)} ${d.peticiones.find((p) => p.id === c.peticionId)?.texto ?? d.hallazgos.find((h) => h.id === c.hallazgoId)?.titulo ?? ''}`;
const abiertas = (d: DatosCorridas) => d.corridas.filter((c) => c.estado === 'en_curso' || c.estado === 'en_cola' || c.estado === 'esperando_aprobacion');
const sufijo = (c: Corrida, d: DatosCorridas) => (pasoDe(c, d.peticiones)?.id ?? '').split('-').slice(1).join('-');
/** Si la corrida ya pasó por un paso con alguno de esos sufijos. */
const yaPaso = (c: Corrida, d: DatosCorridas, ...sufijos: string[]) =>
  rutaDe(c, d.peticiones).slice(0, c.pasoActual).some((p) => sufijos.some((x) => p.id.endsWith('-' + x)));
const nota = (c: Corrida, d: DatosCorridas) => ({ texto: tituloCorrida(c, d), detalle: nombrePaso(pasoDe(c, d.peticiones)?.id ?? '') });

/** Kanban de Producto y Diseño: las notas cambian de columna cuando avanza la corrida. */
export function columnasProducto(d: DatosCorridas): Columna[] {
  const conSpec = abiertas(d).filter((c) => c.carrilId === 'nueva_funcion' || c.carrilId === 'ajuste');
  const enProducto = conSpec.filter((c) => pasoDe(c, d.peticiones)?.areaId === 'producto');
  return [
    { nombre: 'En spec y diseño', color: '#fde68a', notas: enProducto.map((c) => nota(c, d)) },
    { nombre: 'Para aprobar', color: '#bfdbfe', notas: conSpec.filter((c) => sufijo(c, d) === 'aprob-spec').map((c) => nota(c, d)) },
    { nombre: 'Aprobadas', color: '#bbf7d0', notas: conSpec.filter((c) => yaPaso(c, d, 'aprob-spec') || (c.carrilId === 'ajuste' && yaPaso(c, d, 'spec'))).map((c) => nota(c, d)) },
  ];
}

/** Kanban de Calidad: pruebas en rojo, suite corriendo y en verde. */
export function columnasCalidad(d: DatosCorridas): Columna[] {
  const lista = abiertas(d);
  return [
    { nombre: 'Pruebas en rojo', color: '#fecaca', notas: lista.filter((c) => ['pruebas', 'prueba'].includes(sufijo(c, d))).map((c) => nota(c, d)) },
    { nombre: 'Suite corriendo', color: '#fde68a', notas: lista.filter((c) => sufijo(c, d) === 'suite').map((c) => nota(c, d)) },
    { nombre: 'En verde', color: '#bbf7d0', notas: lista.filter((c) => yaPaso(c, d, 'suite')).map((c) => nota(c, d)) },
  ];
}

/** Investigaciones y campañas de RevOps: en curso, esperando a Johan y entregadas. */
export function columnasRevops(d: DatosCorridas): Columna[] {
  const deRevops = d.corridas.filter((c) => c.carrilId === 'investigar' || c.carrilId === 'campana');
  const tipo = (c: Corrida) => ({ texto: tituloCorrida(c, d), detalle: c.carrilId === 'investigar' ? 'Investigar' : 'Campaña' });
  return [
    { nombre: 'En curso', color: '#fbcfe8', notas: deRevops.filter((c) => c.estado === 'en_curso' || c.estado === 'en_cola').map(tipo) },
    { nombre: 'Esperan a Johan', color: '#fde68a', notas: deRevops.filter((c) => c.estado === 'esperando_aprobacion').map(tipo) },
    { nombre: 'Entregadas', color: '#bbf7d0', notas: deRevops.filter((c) => c.estado === 'terminada').map(tipo) },
  ];
}

/**
 * Ritmo de entregas: PRs fusionados por semana (barras) y tiempo de ciclo (línea). Sin datos de
 * ciclo (llegan con los carriles, fase 11) no se dibuja la línea ni se inventa un valor.
 */
export function dibujarRitmo(ctx: Ctx, w: number, h: number, titulo: string, semanas: { etiqueta: string; fusionados: number; ciclo?: number }[]) {
  ctx.fillStyle = '#16191f';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  textoAjustado(ctx, titulo, 30, 64, w - 60, 700, 44);
  const actual = semanas[semanas.length - 1];
  ctx.fillStyle = '#f9a8d4';
  ctx.font = '700 46px Inter, sans-serif';
  ctx.fillText(`${actual?.fusionados ?? 0} PRs esta semana`, 30, 126);
  ctx.fillStyle = '#9aa1ad';
  ctx.font = '500 30px Inter, sans-serif';
  ctx.fillText(actual?.ciclo === undefined ? 'Tiempo de ciclo: — (fase 11)' : `Tiempo de ciclo: ${actual.ciclo} h`, 30, 168);
  const x0 = 40, y0 = h - 60, ancho = w - 80, alto = h - 270;
  ctx.fillStyle = '#232833';
  rectRedondo(ctx, x0 - 14, y0 - alto - 14, ancho + 28, alto + 60, 12);
  ctx.fill();
  const maxF = Math.max(1, ...semanas.map((x) => x.fusionados));
  const conCiclo = semanas.flatMap((x, i) => (x.ciclo === undefined ? [] : [{ i, ciclo: x.ciclo }]));
  const maxC = Math.max(1, ...conCiclo.map((x) => x.ciclo));
  const paso = ancho / semanas.length;
  semanas.forEach((x, i) => {
    const bh = (x.fusionados / maxF) * (alto - 20);
    ctx.fillStyle = i === semanas.length - 1 ? '#D85A9C' : 'rgba(216, 90, 156, 0.45)';
    rectRedondo(ctx, x0 + i * paso + paso * 0.18, y0 - bh, paso * 0.64, bh, 6);
    ctx.fill();
    ctx.fillStyle = '#9aa1ad';
    ctx.font = '500 20px Inter, sans-serif';
    ctx.fillText(x.etiqueta, x0 + i * paso + paso * 0.18, y0 + 30);
  });
  if (!conCiclo.length) return;
  ctx.beginPath();
  conCiclo.forEach((x, n) => {
    const px = x0 + x.i * paso + paso / 2, py = y0 - (x.ciclo / maxC) * (alto - 20);
    if (n) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  });
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.stroke();
}

const ETIQUETA_VISTA: Record<EstadoVistaPrevia['estado'], string> = {
  apagada: '', arrancando: 'Arrancando', lista: 'Abierto', error: 'Con error', sin_modo: 'Sin ejemplo',
};

/** Las filas de la pantalla de Proyectos: cada proyecto con su estado, y el abierto resaltado. */
export function filasProyectos(proyectos: ProyectoLocal[], vista: EstadoVistaPrevia) {
  return proyectos.map((p) => {
    const nombre = nombreDeRepo(p.repo);
    const activo = p.id === vista.proyectoId && vista.estado !== 'apagada';
    const etiqueta = activo ? ETIQUETA_VISTA[vista.estado]
      : p.tipo === 'corrida' ? 'Por revisar'
        : !p.enCarpeta ? 'En GitHub'
          : p.modoEjemplo ? 'Listo' : 'Sin ejemplo';
    return { texto: p.tipo === 'corrida' ? `PR #${p.prNumero} · ${nombre}` : nombre, etiqueta, activo };
  });
}

/** Pantalla de Proyectos de Gerencia: la lista con el proyecto abierto resaltado. */
export function dibujarProyectos(ctx: Ctx, w: number, h: number, titulo: string, proyectos: ProyectoLocal[], vista: EstadoVistaPrevia) {
  ctx.fillStyle = '#16191f';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  textoAjustado(ctx, titulo, 30, 64, w - 60, 700, 44);
  const filas = filasProyectos(proyectos, vista);
  if (!filas.length) {
    ctx.fillStyle = '#9aa1ad';
    ctx.font = '500 28px Inter, sans-serif';
    ctx.fillText('Sin proyectos todavía', 30, 130);
    return;
  }
  filas.slice(0, 5).forEach((f, i) => {
    const y = 120 + i * 88;
    ctx.fillStyle = f.activo ? '#2f3a4f' : '#232833';
    rectRedondo(ctx, 24, y - 50, w - 48, 72, 12);
    ctx.fill();
    const anchoEt = 200;
    ctx.fillStyle = f.activo ? '#ffffff' : '#d6dae2';
    ctx.font = (f.activo ? '700' : '500') + ' 30px Inter, sans-serif';
    ctx.fillText(recortar(ctx, f.texto, w - 120 - anchoEt), 44, y - 4);
    ctx.fillStyle = f.activo ? (f.etiqueta === 'Con error' ? '#9a3b1f' : '#1f7a4d') : '#3a404c';
    rectRedondo(ctx, w - 44 - anchoEt, y - 38, anchoEt, 48, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 26px Inter, sans-serif';
    ctx.fillText(recortar(ctx, f.etiqueta, anchoEt - 24), w - 32 - anchoEt, y - 5);
  });
}

/**
 * Costos de la fábrica: costos fijos del mes con su total y el uso del plan frente al tope.
 * `uso` en null: el uso del plan todavía no tiene fuente (fase 9) y no se dibuja la barra.
 */
export function dibujarCostos(ctx: Ctx, w: number, h: number, titulo: string, costos: { concepto: string; mensual: number }[], moneda: string, uso: number | null, aviso: number) {
  ctx.fillStyle = '#fbfbf8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2b2e33';
  textoAjustado(ctx, titulo, 24, 56, w - 48, 700, 40);
  const valor = (n: number) => `${n.toLocaleString('es-CO')} ${moneda}`;
  ctx.font = '600 26px Inter, sans-serif';
  costos.forEach((c, i) => {
    const y = 112 + i * 44;
    ctx.fillStyle = '#374151';
    ctx.fillText(recortar(ctx, c.concepto, w - 230), 30, y);
    const v = valor(c.mensual);
    ctx.fillText(v, w - 30 - ctx.measureText(v).width, y);
  });
  const yt = 112 + costos.length * 44;
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(30, yt - 26, w - 60, 3);
  ctx.fillStyle = '#111827';
  ctx.font = '700 30px Inter, sans-serif';
  ctx.fillText('Total al mes', 30, yt + 12);
  const total = valor(costos.reduce((t, c) => t + c.mensual, 0));
  ctx.fillText(total, w - 30 - ctx.measureText(total).width, yt + 12);
  // Uso del plan de la semana frente al tope (no es un presupuesto que baja).
  const yb = yt + 64;
  ctx.fillStyle = '#4b5563';
  ctx.font = '600 24px Inter, sans-serif';
  ctx.fillText(uso === null ? 'Uso del plan esta semana: — (fase 9)' : `Uso del plan esta semana: ${uso} %`, 30, yb);
  if (uso === null) return;
  ctx.fillStyle = '#e5e7eb';
  rectRedondo(ctx, 30, yb + 14, w - 60, 26, 13);
  ctx.fill();
  ctx.fillStyle = uso > aviso ? '#ef4444' : '#22c55e';
  rectRedondo(ctx, 30, yb + 14, Math.max(26, ((w - 60) * uso) / 100), 26, 13);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(30 + ((w - 60) * aviso) / 100, yb + 8, 4, 38);
}

/** Pizarra de Desarrollo: diagrama de arquitectura y, debajo, las corridas que están en Desarrollo. */
export function dibujarArquitectura(ctx: Ctx, w: number, h: number, titulo: string, corridas: string[]) {
  ctx.fillStyle = '#fbfbf8';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#2b2e33';
  textoAjustado(ctx, titulo, 24, 56, w - 48, 700, 40);
  const cajas: [string, string][] = [['Web', '#3D8BE0'], ['API', '#3DB37A'], ['Base de datos', '#8E6CD8']];
  const anchoCaja = (w - 24 * 2 - 60 * 2) / 3;
  cajas.forEach(([nombre, color], i) => {
    const x = 24 + i * (anchoCaja + 60);
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    rectRedondo(ctx, x, 96, anchoCaja, 110, 14);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = '700 28px Inter, sans-serif';
    ctx.fillText(recortar(ctx, nombre, anchoCaja - 20), x + 14, 160);
    if (i < cajas.length - 1) {
      ctx.strokeStyle = '#6b7280';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x + anchoCaja + 8, 151); ctx.lineTo(x + anchoCaja + 52, 151);
      ctx.moveTo(x + anchoCaja + 40, 139); ctx.lineTo(x + anchoCaja + 52, 151); ctx.lineTo(x + anchoCaja + 40, 163);
      ctx.stroke();
    }
  });
  ctx.fillStyle = '#9ca3af';
  ctx.font = '700 22px Inter, sans-serif';
  ctx.fillText('CORRIDAS EN DESARROLLO', 24, 252);
  if (!corridas.length) {
    ctx.fillStyle = '#9ca3af';
    ctx.font = '500 26px Inter, sans-serif';
    ctx.fillText('Ninguna corrida en Desarrollo ahora.', 24, 300);
  }
  corridas.slice(0, 3).forEach((t, i) => {
    const y = 270 + i * 90;
    if (y + 76 > h) return;
    ctx.fillStyle = ['#fde68a', '#bfdbfe', '#bbf7d0'][i];
    ctx.fillRect(24, y, w - 48, 76);
    ctx.fillStyle = '#2b2b2b';
    ctx.font = '600 26px Inter, sans-serif';
    ctx.fillText(recortar(ctx, t, w - 80), 40, y + 46);
  });
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const diaMes = (fecha: string) => `${Number(fecha.slice(8, 10))} ${MESES[Number(fecha.slice(5, 7)) - 1]}`;

/** Semanas para "Ritmo de entregas": las anteriores más la actual, que sale de los PRs fusionados. */
export function semanasRitmo(ritmo: SemanaEntregas[], prs: PullRequest[], cicloHoras?: number) {
  const lunes = lunesDe(ahora());
  const estaSemana = prs.filter((p) => p.estado === 'fusionado' && (p.fusionado ?? '') >= lunes).length;
  return [
    ...ritmo.map((r) => ({ etiqueta: diaMes(r.inicio), fusionados: r.fusionados, ciclo: r.cicloHoras })),
    { etiqueta: 'Esta', fusionados: estaSemana, ciclo: cicloHoras },
  ];
}
