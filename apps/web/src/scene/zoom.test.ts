import { describe, expect, it } from 'vitest';
import { PLANTA } from '@/plano';
import { zoomGeneral } from './zoom';

// La terraza vista a 45°: lo que mide en pantalla con zoom 1.
const ANCHO = (PLANTA.ancho + PLANTA.fondo) / Math.SQRT2 + 3;
const ALTO = (PLANTA.ancho + PLANTA.fondo) / Math.sqrt(6) + 4;

describe('zoom de la vista general', () => {
  it('en el PC deja libre el espacio de los paneles, como siempre', () => {
    expect(zoomGeneral(1920, 1080, false)).toBeCloseTo(Math.min((1920 - 680) / ANCHO, (1080 - 110) / ALTO));
  });

  it('en la cámara del celular la terraza entera cabe en la pantalla, sin márgenes de paneles', () => {
    const z = zoomGeneral(393, 852, true);
    expect(z * ANCHO).toBeLessThanOrEqual(393);
    expect(z * ANCHO).toBeGreaterThan(393 * 0.85);
  });

  it('en la cámara con el celular de lado también cabe entera', () => {
    const z = zoomGeneral(852, 393, true);
    expect(z * ANCHO).toBeLessThanOrEqual(852);
    expect(z * ALTO).toBeLessThanOrEqual(393);
  });
});
