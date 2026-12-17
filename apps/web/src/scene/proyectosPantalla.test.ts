import { describe, expect, it } from 'vitest';
import type { ProyectoLocal } from '@jt/shared';
import { filasProyectos } from './dibujosTablero';

const P = (o: Partial<ProyectoLocal>): ProyectoLocal => ({ id: 'p:johan/tienda', tipo: 'proyecto', repo: 'johan/tienda', enCarpeta: true, modoEjemplo: true, ...o });

describe('la pantalla de Proyectos en la escena', () => {
  it('cada proyecto con su estado; el abierto dice si arranca o ya se ve', () => {
    const lista = [
      P({}),
      P({ id: 'p:johan/teslo', repo: 'johan/teslo', enCarpeta: false, modoEjemplo: false }),
      P({ id: 'p:johan/api', repo: 'johan/api', modoEjemplo: false }),
      P({ id: 'c:c-7', tipo: 'corrida', prNumero: 11 }),
    ];
    expect(filasProyectos(lista, { estado: 'lista', proyectoId: 'p:johan/tienda', url: 'http://localhost:5180' })).toEqual([
      { texto: 'tienda', etiqueta: 'Abierto', activo: true },
      { texto: 'teslo', etiqueta: 'En GitHub', activo: false },
      { texto: 'api', etiqueta: 'Sin ejemplo', activo: false },
      { texto: 'PR #11 · tienda', etiqueta: 'Por revisar', activo: false },
    ]);
    expect(filasProyectos(lista, { estado: 'arrancando', proyectoId: 'c:c-7' })[3]).toEqual({ texto: 'PR #11 · tienda', etiqueta: 'Arrancando', activo: true });
    expect(filasProyectos(lista, { estado: 'error', proyectoId: 'p:johan/tienda' })[0].etiqueta).toBe('Con error');
  });
});
