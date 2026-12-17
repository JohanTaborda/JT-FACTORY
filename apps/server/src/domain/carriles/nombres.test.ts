import { describe, expect, it } from 'vitest';
import { resumenCorto } from './nombres';

describe('resumen corto para carpetas y ramas', () => {
  it('minúsculas, sin tildes ni signos, unidas con guiones y hasta 5 palabras', () => {
    expect(resumenCorto('El botón de pagar no se ve en móviles')).toBe('el-boton-de-pagar-no');
    expect(resumenCorto('¿Añadir exportación a CSV?')).toBe('anadir-exportacion-a-csv');
  });

  it('nunca pasa de 40 caracteres ni termina en guion', () => {
    const r = resumenCorto('Internacionalizacionmuylarga desacoplamiento extraordinariamente complicado');
    expect(r.length).toBeLessThanOrEqual(40);
    expect(r.endsWith('-')).toBe(false);
  });

  it('sin palabras útiles, "pedido"', () => {
    expect(resumenCorto('¿¡…!?')).toBe('pedido');
  });
});
