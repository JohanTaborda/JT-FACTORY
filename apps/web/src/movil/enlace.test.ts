import { describe, expect, it } from 'vitest';
import { decisionDelEnlace } from './enlace';

describe('enlace directo a una decisión (desde un aviso)', () => {
  it('lee el id de ?decision=', () => {
    expect(decisionDelEnlace('?decision=d-12')).toBe('d-12');
  });

  it('sin el parámetro no abre ninguna', () => {
    expect(decisionDelEnlace('')).toBeNull();
  });

  it('ignora un valor que no parece un id', () => {
    expect(decisionDelEnlace('?decision=<script>')).toBeNull();
    expect(decisionDelEnlace(`?decision=${'a'.repeat(65)}`)).toBeNull();
  });
});
