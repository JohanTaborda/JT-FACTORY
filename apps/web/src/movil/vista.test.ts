import { describe, expect, it } from 'vitest';
import { borrarPreferenciaVieja, esCelular } from './vista';

describe('qué interfaz ve Johan', () => {
  it('un iPhone es celular en vertical y en horizontal', () => {
    expect(esCelular(393, 852)).toBe(true);
    expect(esCelular(852, 393)).toBe(true);
  });

  it('un iPad y el PC muestran la interfaz de siempre', () => {
    expect(esCelular(820, 1180)).toBe(false);
    expect(esCelular(1920, 1080)).toBe(false);
  });

  it('borra el "Ver versión de PC" guardado antes, para que ningún celular quede en la del PC', () => {
    const guardado = new Map([['jt-vista', 'pc'], ['jt-musica', '1']]);
    borrarPreferenciaVieja({ removeItem: (k: string) => void guardado.delete(k) });
    expect(guardado.has('jt-vista')).toBe(false);
    expect(guardado.get('jt-musica')).toBe('1');
  });
});
