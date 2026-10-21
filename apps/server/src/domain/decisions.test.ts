import { describe, expect, it } from 'vitest';
import { decision } from '../../test/datos';
import { ordenarDecisiones } from './decisions';

describe('orden de Juan', () => {
  it('solo pendientes; primero la prioridad y, dentro de ella, la que más lleva esperando', () => {
    const ds = [
      decision({ id: 'media-nueva', prioridad: 'media', creada: '2026-10-20T09:00' }),
      decision({ id: 'archivada', prioridad: 'urgente', estado: 'archivada' }),
      decision({ id: 'alta', prioridad: 'alta', creada: '2026-10-20T09:30' }),
      decision({ id: 'media-vieja', prioridad: 'media', creada: '2026-10-19T09:00' }),
      decision({ id: 'urgente', prioridad: 'urgente', creada: '2026-10-20T09:50' }),
      decision({ id: 'baja', prioridad: 'baja', creada: '2026-10-01T09:00' }),
    ];
    expect(ordenarDecisiones(ds).map((d) => d.id)).toEqual(['urgente', 'alta', 'media-vieja', 'media-nueva', 'baja']);
  });
});
