import { describe, expect, it } from 'vitest';
import { PISTAS, siguientePista } from './musica';

describe('orden de la música', () => {
  it('nunca repite la pista que acaba de sonar', () => {
    expect(siguientePista(2, 5, () => 0.45)).not.toBe(2);
    for (let i = 0; i < 50; i++) expect(siguientePista(1, 4, Math.random)).not.toBe(1);
  });

  it('la primera vez elige al azar dentro de la lista', () => {
    expect(siguientePista(null, 5, () => 0)).toBe(0);
    expect(siguientePista(null, 5, () => 0.99)).toBe(4);
  });

  it('con una sola pista la repite', () => {
    expect(siguientePista(0, 1, Math.random)).toBe(0);
  });

  it('cada pista apunta a un archivo de public/musica', () => {
    expect(PISTAS.length).toBe(4);
    for (const p of PISTAS) expect(p.archivo).toMatch(/^\/musica\/[\w-]+\.mp3$/);
  });
});
