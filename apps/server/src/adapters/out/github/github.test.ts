import { describe, expect, it } from 'vitest';
import { ErrorAccesoGit } from '../../../ports/git';
import { aPrRemoto, ciDeEjecuciones, errorDeAcceso, huellaToken, venceDeEncabezado } from './github';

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

describe('el token: vencimiento, huella y errores de acceso', () => {
  it('lee el vencimiento del encabezado github-authentication-token-expiration, en hora de Bogotá', () => {
    expect(venceDeEncabezado('2026-11-21 10:03:24 -0500')).toBe('2026-11-21T10:03');
    expect(venceDeEncabezado('2026-11-21 15:03:24 UTC')).toBe('2026-11-21T10:03');
    expect(venceDeEncabezado('2026-11-21 17:03:24 +0200')).toBe('2026-11-21T10:03');
    expect(venceDeEncabezado(undefined)).toBeUndefined();
    expect(venceDeEncabezado('no es una fecha')).toBeUndefined();
  });

  it('la huella identifica el token sin mostrarlo: estable, distinta por token y por secreto', () => {
    const h = huellaToken('github_pat_123', 'secreto');
    expect(h).toMatch(/^[0-9a-f]{12}$/);
    expect(huellaToken('github_pat_123', 'secreto')).toBe(h);
    expect(huellaToken('github_pat_456', 'secreto')).not.toBe(h);
    expect(huellaToken('github_pat_123', 'otro')).not.toBe(h);
    expect(h).not.toContain('123');
  });

  it('401 es token inválido; 403 es sin acceso, salvo el límite de consultas; lo demás no es del token', () => {
    const error = (status: number, headers: Record<string, string> = {}, message = 'x') => Object.assign(new Error(message), { status, response: { headers } });
    expect(errorDeAcceso(error(401))).toMatchObject({ motivo: 'invalido', status: 401 });
    expect(errorDeAcceso(error(403))).toMatchObject({ motivo: 'sin_acceso', status: 403 });
    expect(errorDeAcceso(error(403, { 'x-ratelimit-remaining': '0' }))).toBeNull();
    expect(errorDeAcceso(error(403, {}, 'API rate limit exceeded'))).toBeNull();
    expect(errorDeAcceso(error(500))).toBeNull();
    expect(errorDeAcceso(new Error('sin red'))).toBeNull();
    expect(errorDeAcceso(error(401))).toBeInstanceOf(ErrorAccesoGit);
  });
});
