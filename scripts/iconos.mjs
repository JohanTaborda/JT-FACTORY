// Genera los íconos de la oficina para la pantalla de inicio del celular (PNG, sin dependencias):
// un cuadrado dorado (#E0B43C, color de Gerencia) con una fábrica de bloques en #0f1115.
// Uso: node scripts/iconos.mjs  →  apps/web/public/iconos/
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const ORO = [0xe0, 0xb4, 0x3c];
const OSCURO = [0x0f, 0x11, 0x15];

/** ¿El punto (x, y), en unidades de 0 a 1, cae dentro de la fábrica? */
function fabrica(x, y) {
  const enBase = x >= 0.22 && x <= 0.78 && y >= 0.52 && y <= 0.76;
  const ventana = y >= 0.6 && y <= 0.68 && [0.3, 0.46, 0.62].some((v) => x >= v && x <= v + 0.08);
  if (enBase) return !ventana;
  if (x >= 0.66 && x <= 0.74 && y >= 0.26 && y < 0.52) return true; // chimenea
  // Techo de sierra: tres dientes que suben hacia la derecha.
  const ancho = 0.56 / 3;
  if (x >= 0.22 && x <= 0.78 && y >= 0.4 && y < 0.52) {
    const t = ((x - 0.22) % ancho) / ancho;
    return y >= 0.52 - t * 0.12;
  }
  return false;
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function trozo(tipo, datos) {
  const largo = Buffer.alloc(4); largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo), datos]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

function png(lado) {
  const filas = [];
  const M = 4; // submuestreo 4×4 para bordes suaves
  for (let py = 0; py < lado; py++) {
    const fila = Buffer.alloc(1 + lado * 3);
    for (let px = 0; px < lado; px++) {
      let dentro = 0;
      for (let sy = 0; sy < M; sy++) for (let sx = 0; sx < M; sx++) {
        if (fabrica((px + (sx + 0.5) / M) / lado, (py + (sy + 0.5) / M) / lado)) dentro++;
      }
      const a = dentro / (M * M);
      for (let c = 0; c < 3; c++) fila[1 + px * 3 + c] = Math.round(ORO[c] * (1 - a) + OSCURO[c] * a);
    }
    filas.push(fila);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0); ihdr.writeUInt32BE(lado, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo('IHDR', ihdr), trozo('IDAT', deflateSync(Buffer.concat(filas), { level: 9 })), trozo('IEND', Buffer.alloc(0)),
  ]);
}

const carpeta = new URL('../apps/web/public/iconos/', import.meta.url);
for (const [nombre, lado] of [['icono-192.png', 192], ['icono-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(nombre, carpeta), png(lado));
  console.log(nombre, lado);
}
