// Texturas dibujadas en un canvas: letreros, pizarras, pantallas y pared de marca.
// Se redibujan cuando las fuentes terminan de cargar para que el texto salga en Inter.

import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';

export type Dibujo = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export function crearLienzo(w: number, h: number, dibujar: Dibujo) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = LinearMipmapLinearFilter;
  // Recuerda el último dibujo para repetirlo cuando carguen las fuentes.
  let ultimo = dibujar;
  const redibujar = (d: Dibujo = ultimo) => {
    ultimo = d;
    ctx.clearRect(0, 0, w, h);
    d(ctx, w, h);
    tex.needsUpdate = true;
  };
  redibujar();
  void Promise.all([400, 500, 600, 700].map((p) => document.fonts?.load(`${p} 32px Inter`))).then(() => redibujar(), () => {});
  return { tex, redibujar };
}

export function rectRedondo(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Dibuja un ícono de trazos 24×24 en (x, y) con el tamaño dado. */
export function icono(ctx: CanvasRenderingContext2D, path: string, x: number, y: number, tam: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(tam / 24, tam / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(path));
  ctx.restore();
}

/** Escribe texto reduciendo el tamaño hasta que quepa en `max` px. */
export function textoAjustado(ctx: CanvasRenderingContext2D, texto: string, x: number, y: number, max: number, peso: number, tam: number) {
  let t = tam;
  do {
    ctx.font = `${peso} ${t}px Inter, system-ui, sans-serif`;
    t -= 2;
  } while (ctx.measureText(texto).width > max && t > 12);
  ctx.fillText(texto, x, y);
}

/** Corta un texto con "…" para que quepa en `max` px con la fuente actual. */
export function recortar(ctx: CanvasRenderingContext2D, texto: string, max: number) {
  if (ctx.measureText(texto).width <= max) return texto;
  let s = texto;
  while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s + '…';
}
