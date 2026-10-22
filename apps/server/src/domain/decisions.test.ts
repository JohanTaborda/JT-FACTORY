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

describe('orden de Juan: urgentes y críticas primero, luego por antigüedad', () => {
  const critico = { id: 'h-1', severidad: 'critica' as const };
  const medio = { id: 'h-2', severidad: 'media' as const };

  it('una decisión de un hallazgo crítico va justo después de las urgentes, aunque su prioridad sea menor', () => {
    const ds = [
      decision({ id: 'alta-vieja', prioridad: 'alta', creada: '2026-10-18T09:00' }),
      decision({ id: 'critica', tipo: 'hallazgo', hallazgoId: 'h-1', prioridad: 'media', creada: '2026-10-20T09:00' }),
      decision({ id: 'urgente', prioridad: 'urgente', creada: '2026-10-20T09:30' }),
      decision({ id: 'hallazgo-medio', tipo: 'hallazgo', hallazgoId: 'h-2', prioridad: 'media', creada: '2026-10-19T09:00' }),
    ];
    expect(ordenarDecisiones(ds, [critico, medio]).map((d) => d.id)).toEqual(['urgente', 'critica', 'alta-vieja', 'hallazgo-medio']);
  });

  it('dentro de las urgentes y críticas, primero la que más lleva esperando', () => {
    const ds = [
      decision({ id: 'critica-nueva', hallazgoId: 'h-1', prioridad: 'alta', creada: '2026-10-20T09:00' }),
      decision({ id: 'urgente-nueva', prioridad: 'urgente', creada: '2026-10-20T09:10' }),
      decision({ id: 'urgente-vieja', prioridad: 'urgente', creada: '2026-10-19T09:00' }),
      decision({ id: 'critica-vieja', hallazgoId: 'h-1', prioridad: 'baja', creada: '2026-10-18T09:00' }),
    ];
    expect(ordenarDecisiones(ds, [critico]).map((d) => d.id)).toEqual(['urgente-vieja', 'urgente-nueva', 'critica-vieja', 'critica-nueva']);
  });

  it('una urgente de un hallazgo crítico cuenta como urgente', () => {
    const ds = [
      decision({ id: 'critica', hallazgoId: 'h-1', prioridad: 'media', creada: '2026-10-18T09:00' }),
      decision({ id: 'urgente-critica', hallazgoId: 'h-1', prioridad: 'urgente', creada: '2026-10-20T09:00' }),
    ];
    expect(ordenarDecisiones(ds, [critico]).map((d) => d.id)).toEqual(['urgente-critica', 'critica']);
  });

  it('sin hallazgos (fases 7 a 11) el orden es el de siempre, y deja fuera las cerradas', () => {
    const ds = [
      decision({ id: 'cerrada', prioridad: 'urgente', estado: 'cerrada' }),
      decision({ id: 'media', prioridad: 'media' }),
      decision({ id: 'alta', prioridad: 'alta' }),
    ];
    expect(ordenarDecisiones(ds).map((d) => d.id)).toEqual(['alta', 'media']);
  });
});
