import { describe, expect, it } from 'vitest';
import { crearAlDia, MIN_OCULTA_MS, VENTANA_MS } from './alDia';

describe('ponerse al día al volver a la pestaña', () => {
  it('sin salir de la pestaña, nadie salta', () => {
    const d = crearAlDia();
    expect(d.saltar(1_000)).toBe(false);
  });

  it('tras un rato oculta, salta durante la ventana y después vuelve a caminar normal', () => {
    const d = crearAlDia();
    d.ocultar(10_000);
    d.mostrar(10_000 + MIN_OCULTA_MS);
    expect(d.saltar(10_000 + MIN_OCULTA_MS)).toBe(true);
    expect(d.saltar(10_000 + MIN_OCULTA_MS + VENTANA_MS - 1)).toBe(true);
    expect(d.saltar(10_000 + MIN_OCULTA_MS + VENTANA_MS)).toBe(false);
  });

  it('un cambio de pestaña muy corto no hace saltar a nadie', () => {
    const d = crearAlDia();
    d.ocultar(10_000);
    d.mostrar(10_000 + MIN_OCULTA_MS - 1);
    expect(d.saltar(10_000 + MIN_OCULTA_MS - 1)).toBe(false);
  });

  it('mostrar sin haberse ocultado antes no hace saltar a nadie', () => {
    const d = crearAlDia();
    d.mostrar(50_000);
    expect(d.saltar(50_000)).toBe(false);
  });

  it('cada salida cuenta desde cero', () => {
    const d = crearAlDia();
    d.ocultar(0);
    d.mostrar(MIN_OCULTA_MS);
    d.ocultar(MIN_OCULTA_MS + VENTANA_MS + 10);
    d.mostrar(MIN_OCULTA_MS + VENTANA_MS + 20);
    expect(d.saltar(MIN_OCULTA_MS + VENTANA_MS + 20)).toBe(false);
  });
});
