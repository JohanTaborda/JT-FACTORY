import { describe, expect, it } from 'vitest';
import { bytesDeDescarga, contenidoDe, urlDeCaptura } from './stitch';

describe('respuestas de Stitch', () => {
  it('encuentra la captura de la pantalla donde venga', () => {
    expect(urlDeCaptura({ outputComponents: [{}, { design: { screens: [{ name: 'projects/1/screens/2', screenshot: { downloadUrl: 'https://s/1' } }] } }] })).toBe('https://s/1');
    expect(urlDeCaptura({ name: 'x' })).toBeNull();
  });

  it('lee structuredContent o el JSON del texto', () => {
    expect(contenidoDe({ structuredContent: { name: 'projects/9' } })).toEqual({ name: 'projects/9' });
    expect(contenidoDe({ content: [{ type: 'text', text: '{"name":"projects/9"}' }] })).toEqual({ name: 'projects/9' });
  });

  it('decodifica la imagen que llega en base64 dentro de un JSON', () => {
    const png = Buffer.from('png de prueba');
    const json = new TextEncoder().encode(JSON.stringify({ imageMetadata: { mimeType: 'png' }, dataString: png.toString('base64') }));
    expect(Buffer.from(bytesDeDescarga('application/json; charset=utf-8', json)).toString()).toBe('png de prueba');
    expect(bytesDeDescarga('image/png', png)).toBe(png);
  });
});
