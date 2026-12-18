import { describe, expect, it } from 'vitest';
import { urlVistaPrevia } from './vistaPrevia';

describe('dirección de la vista previa', () => {
  it('desde el celular por Tailscale va al puerto 8443 de la misma dirección', () => {
    expect(urlVistaPrevia({ protocol: 'https:', hostname: 'desktop-t1l3iqe.tail1.ts.net' }, 5180)).toBe('https://desktop-t1l3iqe.tail1.ts.net:8443/');
  });

  it('en el PC va directo al puerto local', () => {
    expect(urlVistaPrevia({ protocol: 'http:', hostname: 'localhost' }, 5180)).toBe('http://localhost:5180/');
  });
});
