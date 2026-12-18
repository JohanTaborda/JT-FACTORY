import { describe, expect, it } from 'vitest';
import { esCelular } from './vista';

describe('qué interfaz ve Johan', () => {
  it('un iPhone es celular en vertical y en horizontal', () => {
    expect(esCelular(393, 852, 'auto')).toBe(true);
    expect(esCelular(852, 393, 'auto')).toBe(true);
  });

  it('un iPad y el PC muestran la interfaz de siempre', () => {
    expect(esCelular(820, 1180, 'auto')).toBe(false);
    expect(esCelular(1920, 1080, 'auto')).toBe(false);
  });

  it('con "Ver versión de PC" el celular muestra la interfaz del PC', () => {
    expect(esCelular(393, 852, 'pc')).toBe(false);
  });
});
