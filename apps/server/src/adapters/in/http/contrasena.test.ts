import { describe, expect, it } from 'vitest';
import { crearHash, verificarHash } from './contrasena';

describe('hash de la contraseña (scrypt)', () => {
  it('verifica la contraseña correcta y rechaza las demás', () => {
    const hash = crearHash('una frase larga y propia');
    expect(hash).toMatch(/^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(hash).not.toContain('una frase');
    expect(verificarHash('una frase larga y propia', hash)).toBe(true);
    expect(verificarHash('una frase larga y propiA', hash)).toBe(false);
    expect(verificarHash('', hash)).toBe(false);
  });

  it('cada hash lleva su propia sal', () => {
    expect(crearHash('igual')).not.toBe(crearHash('igual'));
  });

  it('un hash vacío o mal formado nunca deja entrar', () => {
    expect(verificarHash('x', '')).toBe(false);
    expect(verificarHash('x', 'texto-plano')).toBe(false);
    expect(verificarHash('x', 'scrypt$1$1$1$$')).toBe(false);
  });
});
