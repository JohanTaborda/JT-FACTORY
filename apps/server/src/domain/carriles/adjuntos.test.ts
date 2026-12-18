import { describe, expect, it } from 'vitest';
import { LIMITES_ADJUNTOS, nombreSeguro, problemaDeAdjuntos, seccionAdjuntos, tipoDeAdjunto } from './adjuntos';

const bytes = (...xs: number[]) => new Uint8Array(xs);
const texto = (t: string) => new TextEncoder().encode(t);

describe('tipoDeAdjunto: se decide por el contenido, no por lo que dice el nombre', () => {
  it('reconoce imágenes y PDF por sus primeros bytes', () => {
    expect(tipoDeAdjunto('a.png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png');
    expect(tipoDeAdjunto('a.jpg', bytes(0xff, 0xd8, 0xff, 0xe0, 0))).toBe('image/jpeg');
    expect(tipoDeAdjunto('a.gif', texto('GIF89a...'))).toBe('image/gif');
    expect(tipoDeAdjunto('a.webp', texto('RIFF\0\0\0\0WEBPVP8 '))).toBe('image/webp');
    expect(tipoDeAdjunto('a.pdf', texto('%PDF-1.7\n...'))).toBe('application/pdf');
  });

  it('acepta texto con extensión conocida, en UTF-8 y sin bytes nulos', () => {
    expect(tipoDeAdjunto('notas.md', texto('# Título\nÁrbol con tildes'))).toBe('text/markdown');
    expect(tipoDeAdjunto('datos.csv', texto('a,b\n1,2'))).toBe('text/csv');
    expect(tipoDeAdjunto('error.log', texto('TypeError: x'))).toBe('text/plain');
    expect(tipoDeAdjunto('datos.json', texto('{"a":1}'))).toBe('application/json');
  });

  it('rechaza lo demás: ejecutables, texto binario, un PNG renombrado a .exe no importa, sí un .exe', () => {
    expect(tipoDeAdjunto('programa.exe', bytes(0x4d, 0x5a, 0x90, 0))).toBeNull();
    expect(tipoDeAdjunto('notas.txt', bytes(0x61, 0x00, 0x62))).toBeNull();
    expect(tipoDeAdjunto('notas.txt', bytes(0xc3, 0x28))).toBeNull();
    expect(tipoDeAdjunto('proyecto.zip', bytes(0x50, 0x4b, 0x03, 0x04))).toBeNull();
    expect(tipoDeAdjunto('sin-extension', texto('hola'))).toBeNull();
    expect(tipoDeAdjunto('vacio.txt', bytes())).toBeNull();
  });

  it('una imagen con extensión equivocada se acepta por su contenido', () => {
    expect(tipoDeAdjunto('captura.txt', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
  });
});

describe('nombreSeguro', () => {
  it('deja solo el nombre, sin carpetas ni caracteres raros, y conserva la extensión', () => {
    expect(nombreSeguro('../../etc/passwd', [])).toBe('passwd');
    expect(nombreSeguro('C:\\Users\\Johan\\Captura de pantalla (1).png', [])).toBe('Captura-de-pantalla-1.png');
    expect(nombreSeguro('Diseño final.pdf', [])).toBe('Diseno-final.pdf');
    expect(nombreSeguro('.env', [])).toBe('env');
    expect(nombreSeguro('???', [])).toBe('adjunto');
  });

  it('no repite nombres dentro de la misma petición', () => {
    expect(nombreSeguro('a.png', ['a.png'])).toBe('a-2.png');
    expect(nombreSeguro('a.png', ['a.png', 'a-2.png'])).toBe('a-3.png');
  });

  it('recorta los nombres largos sin perder la extensión', () => {
    const n = nombreSeguro(`${'x'.repeat(200)}.png`, []);
    expect(n.length).toBeLessThanOrEqual(80);
    expect(n.endsWith('.png')).toBe(true);
  });
});

describe('problemaDeAdjuntos: los límites de la petición', () => {
  const MB = 1024 * 1024;
  it('acepta hasta 5 archivos de 10 MB y 25 MB en total', () => {
    expect(LIMITES_ADJUNTOS).toEqual({ maxArchivos: 5, maxBytes: 10 * MB, maxTotal: 25 * MB });
    expect(problemaDeAdjuntos([{ nombre: 'a.png', tamano: 5 * MB }, { nombre: 'b.png', tamano: 5 * MB }])).toBeNull();
  });

  it('explica qué límite se pasó', () => {
    expect(problemaDeAdjuntos(Array.from({ length: 6 }, (_, i) => ({ nombre: `${i}.png`, tamano: 1 })))).toMatch(/máximo 5 archivos/);
    expect(problemaDeAdjuntos([{ nombre: 'grande.pdf', tamano: 11 * MB }])).toMatch(/grande\.pdf.*10 MB/);
    expect(problemaDeAdjuntos([{ nombre: 'a.pdf', tamano: 9 * MB }, { nombre: 'b.pdf', tamano: 9 * MB }, { nombre: 'c.pdf', tamano: 9 * MB }])).toMatch(/25 MB/);
    expect(problemaDeAdjuntos([{ nombre: 'vacio.txt', tamano: 0 }])).toMatch(/vacio\.txt.*vacío/);
  });
});

describe('seccionAdjuntos: lo que leen Juan y los pasos', () => {
  it('lista cada archivo con su ruta en la copia, su tipo y su tamaño', () => {
    const s = seccionAdjuntos([{ nombre: 'captura.png', tipo: 'image/png', tamano: 2048 }, { nombre: 'notas.md', tipo: 'text/markdown', tamano: 10 }], '.fabrica/adjuntos');
    expect(s).toContain('- .fabrica/adjuntos/captura.png (imagen, 2.0 KB)');
    expect(s).toContain('- .fabrica/adjuntos/notas.md (texto, 10 B)');
    expect(s).toMatch(/Read/);
  });

  it('sin copia del repositorio, avisa que no se pueden leer', () => {
    expect(seccionAdjuntos([{ nombre: 'a.pdf', tipo: 'application/pdf', tamano: 1 }], null)).toMatch(/a\.pdf.*no se pudieron copiar/s);
  });

  it('sin adjuntos', () => {
    expect(seccionAdjuntos([], '.fabrica/adjuntos')).toBe('Sin adjuntos.');
  });
});
