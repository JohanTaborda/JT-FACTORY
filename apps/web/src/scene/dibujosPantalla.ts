// Ilustraciones animadas de las pantallas de los puestos (sección "Pantallas de los puestos"): una
// por área, más el brief de Juan y la bandeja de Johan. Son una señal de estado, no un contenido
// real: solo formas y colores, sin texto legible ni datos de los repositorios. `t` es el tiempo en
// segundos y avanza a pocos cuadros por segundo.
import type { AreaId } from '@jt/shared';

export type TemaPantalla = Exclude<AreaId, 'gerencia'> | 'brief' | 'bandeja';

export interface ContextoPantalla {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number;
  /** Color del área: acentos de la ilustración. */
  color: string;
  /** Solo la bandeja: cuántas decisiones esperan (se dibujan hasta 4 tarjetas). */
  cantidad: number;
}

/** Números pseudoaleatorios estables: la misma fila tiene siempre el mismo largo. */
const azar = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const caja = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, r = 2) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), r);
  ctx.fill();
};

/** Desarrollo: líneas de código de colores que avanzan, con fondo de editor oscuro. */
function codigo({ ctx, w, h, t, color }: ContextoPantalla) {
  ctx.fillStyle = '#161b26';
  ctx.fillRect(0, 0, w, h);
  caja(ctx, 0, 0, 14, h, '#11151d', 0);
  const alto = 7;
  const desde = Math.floor(t * 2);
  const colores = ['#7aa2f7', '#9ece6a', '#e0af68', '#bb9af7', '#7dcfff', color];
  for (let i = 0; i < Math.ceil(h / alto); i++) {
    const n = desde + i;
    const y = 4 + i * alto;
    caja(ctx, 4, y + 1, 6, 3, '#2c3445', 1);                      // número de línea
    let x = 18 + Math.floor(azar(n) * 4) * 8;                       // sangría
    const piezas = 1 + Math.floor(azar(n + 0.5) * 3);
    for (let k = 0; k < piezas; k++) {
      const largo = 10 + azar(n * 3 + k) * 34;
      caja(ctx, x, y, largo, 4, colores[Math.floor(azar(n * 7 + k) * colores.length)], 1.5);
      x += largo + 5;
    }
  }
  // Cursor que parpadea en la última línea.
  if (Math.floor(t * 2) % 2 === 0) caja(ctx, 18, 4 + (Math.ceil(h / alto) - 2) * alto, 3, 6, '#e6e6e6', 0);
}

/** Calidad: lista de pruebas que se marcan en verde o en rojo, con barra de progreso. */
function pruebas({ ctx, w, h, t }: ContextoPantalla) {
  ctx.fillStyle = '#10161c';
  ctx.fillRect(0, 0, w, h);
  const filas = 8;
  const ciclo = filas + 3;
  const hechas = Math.floor(t * 1.5) % ciclo;
  const alto = (h - 16) / filas;
  let rojas = 0;
  for (let i = 0; i < filas; i++) {
    const y = 4 + i * alto;
    const roja = azar(i + Math.floor(t * 1.5 / ciclo) * 13) < 0.2;
    const marca = i < hechas ? (roja ? '#ef4444' : '#22c55e') : '#334155';
    if (i < hechas && roja) rojas++;
    caja(ctx, 6, y + 1, 6, 6, marca, 3);
    caja(ctx, 18, y + 2, 30 + azar(i) * 70, 3.5, i < hechas ? '#94a3b8' : '#475569', 1.5);
  }
  caja(ctx, 6, h - 9, w - 12, 4, '#1e293b', 2);
  caja(ctx, 6, h - 9, (w - 12) * Math.min(1, hechas / filas), 4, rojas ? '#ef4444' : '#22c55e', 2);
}

/** Producto y Diseño: una maqueta de pantalla con cajas y una paleta de color. */
function maqueta({ ctx, w, h, t, color }: ContextoPantalla) {
  ctx.fillStyle = '#eef0f4';
  ctx.fillRect(0, 0, w, h);
  caja(ctx, 6, 6, w - 12, 10, color, 2);                            // barra superior
  const paso = Math.floor(t * 0.8) % 4;                             // la maqueta se arma por partes
  caja(ctx, 6, 22, (w - 18) * 0.55, h - 46, paso >= 1 ? '#c7d0dd' : '#dde2ea', 3);
  caja(ctx, 6 + (w - 18) * 0.55 + 6, 22, (w - 18) * 0.45, (h - 52) / 2, paso >= 2 ? '#c7d0dd' : '#dde2ea', 3);
  caja(ctx, 6 + (w - 18) * 0.55 + 6, 28 + (h - 52) / 2, (w - 18) * 0.45, (h - 52) / 2, paso >= 3 ? '#c7d0dd' : '#dde2ea', 3);
  const paleta = [color, '#f59e0b', '#10b981', '#6366f1', '#ec4899'];
  paleta.forEach((c, i) => caja(ctx, 6 + i * 16, h - 18, 12, 12, c, 6));
  // Puntero que se mueve sobre la maqueta.
  const px = 30 + (Math.sin(t * 0.9) * 0.5 + 0.5) * (w - 60);
  const py = 30 + (Math.cos(t * 0.7) * 0.5 + 0.5) * (h - 70);
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.moveTo(px, py); ctx.lineTo(px + 7, py + 7); ctx.lineTo(px + 2, py + 8);
  ctx.fill();
}

/** Auditoría: un registro de errores y una gráfica pequeña. */
function registro({ ctx, w, h, t }: ContextoPantalla) {
  ctx.fillStyle = '#131418';
  ctx.fillRect(0, 0, w, h);
  const desde = Math.floor(t * 1.2);
  for (let i = 0; i < 6; i++) {
    const n = desde + i;
    const y = 5 + i * 8;
    const nivel = azar(n) < 0.25 ? '#ef4444' : azar(n) < 0.55 ? '#f59e0b' : '#64748b';
    caja(ctx, 5, y + 1, 4, 4, nivel, 2);
    caja(ctx, 13, y + 1.5, 20 + azar(n + 2) * 80, 3, '#3f4451', 1.5);
  }
  // Gráfica de línea abajo.
  const base = h - 6;
  ctx.strokeStyle = '#f87171';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let x = 0; x <= 12; x++) {
    const v = azar(x + desde * 0.25) * 0.6 + 0.2;
    const px = 6 + x * ((w - 12) / 12);
    const py = base - v * (h - 60);
    if (x) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.stroke();
}

/** DevSecOps: una terminal con líneas que avanzan y un tablero de estado. */
function terminal({ ctx, w, h, t }: ContextoPantalla) {
  ctx.fillStyle = '#05080a';
  ctx.fillRect(0, 0, w, h);
  const ancho = w * 0.66;
  const desde = Math.floor(t * 2.5);
  for (let i = 0; i < 10; i++) {
    const n = desde + i;
    caja(ctx, 5, 5 + i * 8.5, 4, 3, '#22c55e', 1);                  // el prompt
    caja(ctx, 12, 5 + i * 8.5, 8 + azar(n) * (ancho - 26), 3, azar(n + 1) < 0.15 ? '#facc15' : '#4ade80', 1);
  }
  // Tablero de estado a la derecha: luces de servicios.
  caja(ctx, ancho + 4, 4, w - ancho - 8, h - 8, '#0f172a', 3);
  for (let i = 0; i < 4; i++) {
    const ok = azar(i + Math.floor(t / 3)) > 0.12;
    caja(ctx, ancho + 10, 12 + i * 18, 8, 8, ok ? '#22c55e' : '#ef4444', 4);
    caja(ctx, ancho + 22, 15 + i * 18, w - ancho - 34, 3, '#334155', 1.5);
  }
}

/** RevOps: gráficas de barras y resultados de búsqueda. */
function barras({ ctx, w, h, t, color }: ContextoPantalla) {
  ctx.fillStyle = '#f5f7fb';
  ctx.fillRect(0, 0, w, h);
  const barrasW = w * 0.5;
  const crece = Math.min(1, (t % 6) / 3);
  for (let i = 0; i < 6; i++) {
    const v = (0.3 + azar(i + Math.floor(t / 6) * 7) * 0.65) * crece;
    const bh = v * (h - 18);
    caja(ctx, 8 + i * ((barrasW - 10) / 6), h - 8 - bh, (barrasW - 10) / 6 - 4, bh, i % 2 ? color : '#94a3b8', 1.5);
  }
  caja(ctx, 6, h - 8, barrasW - 6, 1.5, '#cbd5e1', 0);
  // Resultados de búsqueda: caja de búsqueda y filas.
  caja(ctx, barrasW + 6, 6, w - barrasW - 12, 9, '#e2e8f0', 4);
  for (let i = 0; i < 5; i++) {
    const y = 22 + i * 14;
    caja(ctx, barrasW + 6, y, (w - barrasW - 12) * (0.5 + azar(i + Math.floor(t)) * 0.4), 3.5, '#3b82f6', 1.5);
    caja(ctx, barrasW + 6, y + 6, (w - barrasW - 12) * 0.9, 2.5, '#cbd5e1', 1);
  }
}

/** Administración: una hoja de cálculo con celdas que se llenan. */
function hoja({ ctx, w, h, t, color }: ContextoPantalla) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  const cols = 5;
  const filas = 9;
  const cw = (w - 6) / cols;
  const ch = (h - 6) / filas;
  caja(ctx, 3, 3, w - 6, ch, '#e2e8f0', 0);                         // encabezado
  const llenas = Math.floor(t * 4) % (cols * (filas - 1) + 6);
  for (let f = 1; f < filas; f++) {
    for (let c = 0; c < cols; c++) {
      const i = (f - 1) * cols + c;
      if (i < llenas) caja(ctx, 3 + c * cw + 3, 3 + f * ch + ch * 0.35, cw * (0.35 + azar(i) * 0.5), ch * 0.3, c === cols - 1 ? color : '#64748b', 1);
    }
  }
  ctx.strokeStyle = '#d4d9e1';
  ctx.lineWidth = 0.6;
  for (let c = 0; c <= cols; c++) { ctx.beginPath(); ctx.moveTo(3 + c * cw, 3); ctx.lineTo(3 + c * cw, h - 3); ctx.stroke(); }
  for (let f = 0; f <= filas; f++) { ctx.beginPath(); ctx.moveTo(3, 3 + f * ch); ctx.lineTo(w - 3, 3 + f * ch); ctx.stroke(); }
}

/** Juan: un documento con bloques de texto mientras arma un brief. */
function brief({ ctx, w, h, t, color }: ContextoPantalla) {
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, w, h);
  caja(ctx, w * 0.15, 4, w * 0.7, h - 4, '#ffffff', 2);
  const x = w * 0.15 + 8;
  const ancho = w * 0.7 - 16;
  caja(ctx, x, 10, ancho * 0.5, 5, color, 1.5);                     // título
  const escritas = Math.floor(t * 3) % 16;
  for (let i = 0; i < escritas; i++) {
    const y = 22 + i * 6 + Math.floor(i / 4) * 4;                   // párrafos
    if (y > h - 6) break;
    caja(ctx, x, y, ancho * (i % 4 === 3 ? 0.55 : 0.85 + azar(i) * 0.15), 2.5, '#9ca3af', 1);
  }
}

/** Johan: la bandeja, con una tarjeta por decisión que espera (hasta 4). */
function bandeja({ ctx, w, h, cantidad, color }: ContextoPantalla) {
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, w, h);
  caja(ctx, 6, 5, w * 0.4, 5, '#374151', 2);
  const n = Math.min(4, cantidad);
  const alto = (h - 20) / 4 - 3;
  for (let i = 0; i < n; i++) {
    const y = 15 + i * (alto + 3);
    caja(ctx, 6, y, w - 12, alto, '#1f2937', 3);
    caja(ctx, 6, y, 4, alto, i === 0 ? '#ef4444' : color, 2);
    caja(ctx, 15, y + 4, (w - 30) * (0.5 + azar(i) * 0.4), 3.5, '#d1d5db', 1.5);
    caja(ctx, 15, y + alto - 7, (w - 30) * 0.35, 3, '#6b7280', 1.5);
  }
}

export const DIBUJOS: Record<TemaPantalla, (c: ContextoPantalla) => void> = {
  desarrollo: codigo, qa: pruebas, producto: maqueta, auditoria: registro, devsecops: terminal,
  revops: barras, administracion: hoja, brief, bandeja,
};

/** Pantalla apagada: oscura, con un reflejo tenue en diagonal. */
export function dibujarApagada(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#0b0f14';
  ctx.fillRect(0, 0, w, h);
  const reflejo = ctx.createLinearGradient(0, 0, w, h);
  reflejo.addColorStop(0.25, 'rgba(255,255,255,0)');
  reflejo.addColorStop(0.42, 'rgba(255,255,255,0.07)');
  reflejo.addColorStop(0.5, 'rgba(255,255,255,0.02)');
  reflejo.addColorStop(0.62, 'rgba(255,255,255,0)');
  ctx.fillStyle = reflejo;
  ctx.fillRect(0, 0, w, h);
}
