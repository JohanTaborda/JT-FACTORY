// Reglas de los adjuntos de una petición: qué tipos se aceptan (por su contenido, no por el nombre),
// los límites, el nombre con que se guardan y cómo se les presentan a Juan y a los pasos.
import type { ArchivoAdjunto } from '@jt/shared';

const MB = 1024 * 1024;
export const LIMITES_ADJUNTOS = { maxArchivos: 5, maxBytes: 10 * MB, maxTotal: 25 * MB } as const;

/** Extensiones de texto que se aceptan y su tipo. El contenido debe ser UTF-8 sin bytes nulos. */
const TEXTO: Record<string, string> = {
  txt: 'text/plain', log: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv',
  json: 'application/json', yml: 'text/yaml', yaml: 'text/yaml', xml: 'text/plain', html: 'text/plain',
  css: 'text/plain', js: 'text/plain', jsx: 'text/plain', ts: 'text/plain', tsx: 'text/plain', sql: 'text/plain',
};

const empieza = (d: Uint8Array, ...xs: number[]) => d.length >= xs.length && xs.every((x, i) => d[i] === x);
const ascii = (d: Uint8Array, desde: number, t: string) => [...t].every((ch, i) => d[desde + i] === ch.charCodeAt(0));

/** Tipo MIME del adjunto según su contenido; null si no se acepta. */
export function tipoDeAdjunto(nombre: string, datos: Uint8Array): string | null {
  if (!datos.length) return null;
  if (empieza(datos, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (empieza(datos, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (ascii(datos, 0, 'GIF8')) return 'image/gif';
  if (ascii(datos, 0, 'RIFF') && ascii(datos, 8, 'WEBP')) return 'image/webp';
  if (ascii(datos, 0, '%PDF-')) return 'application/pdf';
  const ext = nombre.includes('.') ? nombre.split('.').pop()!.toLowerCase() : '';
  const tipo = TEXTO[ext];
  if (!tipo || datos.includes(0)) return null;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(datos);
    return tipo;
  } catch {
    return null;
  }
}

const limpiar = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '');

/** Nombre con que se guarda: sin carpetas, sin caracteres raros, con su extensión y sin repetir. */
export function nombreSeguro(nombre: string, existentes: string[]): string {
  const solo = nombre.split(/[\\/]/).pop()!.replace(/^\.+/, '');
  const punto = solo.lastIndexOf('.');
  const ext = punto > 0 ? limpiar(solo.slice(punto + 1)).slice(0, 10) : '';
  const base = (limpiar(punto > 0 ? solo.slice(0, punto) : solo) || 'adjunto').slice(0, 80 - (ext ? ext.length + 1 : 0) - 3);
  const con = (b: string) => (ext ? `${b}.${ext}` : b);
  let candidato = con(base);
  for (let n = 2; existentes.includes(candidato); n++) candidato = con(`${base}-${n}`);
  return candidato;
}

/** Qué límite se pasó, dicho para Johan; null si todo cabe. */
export function problemaDeAdjuntos(archivos: { nombre: string; tamano: number }[]): string | null {
  if (archivos.length > LIMITES_ADJUNTOS.maxArchivos) return `Puedes adjuntar máximo ${LIMITES_ADJUNTOS.maxArchivos} archivos por pedido.`;
  for (const a of archivos) {
    if (a.tamano <= 0) return `«${a.nombre}» está vacío.`;
    if (a.tamano > LIMITES_ADJUNTOS.maxBytes) return `«${a.nombre}» pesa más de 10 MB, el máximo por archivo.`;
  }
  if (archivos.reduce((s, a) => s + a.tamano, 0) > LIMITES_ADJUNTOS.maxTotal) return 'Los adjuntos pasan de 25 MB en total, el máximo por pedido.';
  return null;
}

const tamano = (b: number) => (b < 1024 ? `${b} B` : b < MB ? `${(b / 1024).toFixed(1)} KB` : `${(b / MB).toFixed(1)} MB`);
const clase = (tipo: string) => (tipo.startsWith('image/') ? 'imagen' : tipo === 'application/pdf' ? 'PDF' : 'texto');

/** La sección <adjuntos> del brief y de cada paso: dónde están en la copia y qué son. */
export function seccionAdjuntos(archivos: Pick<ArchivoAdjunto, 'nombre' | 'tipo' | 'tamano'>[], carpeta: string | null): string {
  if (!archivos.length) return 'Sin adjuntos.';
  const lineas = archivos.map((a) => `- ${carpeta ? `${carpeta}/` : ''}${a.nombre} (${clase(a.tipo)}, ${tamano(a.tamano)})`);
  return carpeta
    ? [...lineas, '', 'Son material de apoyo de Johan, en tu carpeta de trabajo. Léelos con Read antes de escribir (Read también abre imágenes y PDF). No los agregues al repositorio.'].join('\n')
    : [...lineas, '', 'Johan adjuntó estos archivos, pero no se pudieron copiar a tu carpeta de trabajo: decláralo en los supuestos.'].join('\n');
}
