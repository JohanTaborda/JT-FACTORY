import { describe, expect, it } from 'vitest';
import { aPrRemoto, ciDeEjecuciones } from './github';

const run = (workflow_id: number, run_number: number, status: string, conclusion: string | null) => ({ workflow_id, run_number, status, conclusion });

describe('CI desde las ejecuciones de GitHub Actions del commit', () => {
  it('sin ejecuciones: el repositorio no tiene Actions para este PR → "sin CI"', () => {
    expect(ciDeEjecuciones([])).toBe('sin_ci');
  });

  it('en curso si alguna no ha terminado; rojo si alguna falló; verde si todas pasaron', () => {
    expect(ciDeEjecuciones([run(1, 1, 'completed', 'success'), run(2, 1, 'in_progress', null)])).toBe('pendiente');
    expect(ciDeEjecuciones([run(1, 1, 'completed', 'success'), run(2, 1, 'completed', 'failure')])).toBe('rojo');
    expect(ciDeEjecuciones([run(1, 1, 'completed', 'success'), run(2, 1, 'completed', 'skipped')])).toBe('verde');
    expect(ciDeEjecuciones([run(1, 1, 'queued', null)])).toBe('pendiente');
  });

  it('de cada workflow cuenta solo la ejecución más reciente (un reintento en verde corrige el rojo)', () => {
    expect(ciDeEjecuciones([run(1, 1, 'completed', 'failure'), run(1, 2, 'completed', 'success')])).toBe('verde');
    expect(ciDeEjecuciones([run(1, 3, 'completed', 'failure'), run(1, 2, 'completed', 'success')])).toBe('rojo');
  });
});

describe('PR de la API de GitHub al del motor', () => {
  const api = {
    number: 7, title: 'Agregar botón de exportar', html_url: 'https://github.com/johan/prueba/pull/7',
    head: { ref: 'feature/exportar', sha: 'aaa111' }, draft: false, state: 'open',
    created_at: '2026-10-20T14:00:00Z', merged_at: null, closed_at: null,
  };

  it('abierto, con fechas en hora de Bogotá', () => {
    expect(aPrRemoto('johan/prueba', api, 'verde')).toEqual({
      repo: 'johan/prueba', numero: 7, titulo: 'Agregar botón de exportar', url: 'https://github.com/johan/prueba/pull/7',
      rama: 'feature/exportar', sha: 'aaa111', borrador: false, estado: 'abierto', ci: 'verde', abierto: '2026-10-20T09:00',
    });
  });

  it('fusionado o cerrado sin fusionar', () => {
    expect(aPrRemoto('johan/prueba', { ...api, state: 'closed', merged_at: '2026-10-21T02:00:00Z', closed_at: '2026-10-21T02:00:00Z' }))
      .toMatchObject({ estado: 'fusionado', fusionado: '2026-10-20T21:00' });
    expect(aPrRemoto('johan/prueba', { ...api, state: 'closed', closed_at: '2026-10-21T02:00:00Z' }))
      .toMatchObject({ estado: 'cerrado', cerrado: '2026-10-20T21:00' });
  });

  it('un borrador se marca como tal', () => {
    expect(aPrRemoto('johan/prueba', { ...api, draft: true }).borrador).toBe(true);
  });
});
