import { describe, expect, it } from 'vitest';
import { estadoAvisos } from './avisos';

describe('cuándo se pueden activar los avisos', () => {
  it('en el iPhone hay que agregar la oficina a la pantalla de inicio primero', () => {
    expect(estadoAvisos({ ios: true, instalada: false, push: false })).toBe('instalar');
    expect(estadoAvisos({ ios: true, instalada: false, push: true })).toBe('instalar');
  });

  it('ya instalada en el iPhone, o en Android y el PC, se pueden activar', () => {
    expect(estadoAvisos({ ios: true, instalada: true, push: true })).toBe('si');
    expect(estadoAvisos({ ios: false, instalada: false, push: true })).toBe('si');
  });

  it('un navegador sin Web Push no los ofrece', () => {
    expect(estadoAvisos({ ios: false, instalada: false, push: false })).toBe('no');
    expect(estadoAvisos({ ios: true, instalada: true, push: false })).toBe('no');
  });
});
