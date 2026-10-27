import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iniciarScheduler, iniciarTareasServidor, msHastaLas } from './scheduler';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('consulta periódica', () => {
  it('sincroniza al arrancar y cada 5 minutos; revisa alertas cada minuto y justo después de cada consulta', async () => {
    const sincronizar = vi.fn(async () => ({ repos: 1, prs: 0, errores: [] }));
    const revisarAlertas = vi.fn();
    const detener = iniciarScheduler({ sincronizar, revisarAlertas });
    await vi.advanceTimersByTimeAsync(0);
    expect(sincronizar).toHaveBeenCalledTimes(1);
    expect(revisarAlertas).toHaveBeenCalledTimes(1);       // la alerta de un token inválido llega al arrancar
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sincronizar).toHaveBeenCalledTimes(2);
    expect(revisarAlertas).toHaveBeenCalledTimes(1 + 5 + 1);
    detener();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(sincronizar).toHaveBeenCalledTimes(2);
  });

  it('no empieza una consulta mientras la anterior sigue corriendo, y sobrevive a un error', async () => {
    let terminar = () => {};
    const sincronizar = vi.fn()
      .mockImplementationOnce(() => new Promise((ok) => { terminar = () => ok({ repos: 0, prs: 0, errores: [] }); }))
      .mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValue({ repos: 0, prs: 0, errores: [] });
    const errores: string[] = [];
    const detener = iniciarScheduler({ sincronizar, revisarAlertas: () => {}, avisar: (m) => errores.push(m) });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sincronizar).toHaveBeenCalledTimes(1);          // la primera sigue esperando
    terminar();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sincronizar).toHaveBeenCalledTimes(2);          // esta falla
    expect(errores.join()).toContain('sin red');
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(sincronizar).toHaveBeenCalledTimes(3);
    detener();
  });

  it('los avisos de la consulta (GITHUB_REPOS, una lista vacía) quedan en el registro', async () => {
    const avisos = ['GITHUB_REPOS: el token no ve johan/privado; no se sigue.'];
    const registro: string[] = [];
    const detener = iniciarScheduler({
      sincronizar: async () => ({ repos: 1, prs: 0, errores: [], avisos }), revisarAlertas: () => {}, avisar: (m) => registro.push(m),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(registro).toEqual(['GitHub: GITHUB_REPOS: el token no ve johan/privado; no se sigue.']);
    detener();
  });
});

describe('tareas del servidor: respaldo nocturno y aviso de vida', () => {
  const salud = (estado: 'ok' | 'error' = 'ok') => () => ({ estado, version: '0.10.0', base: estado });

  it('calcula cuánto falta para las 3:00 de Bogotá (UTC-5, sin horario de verano)', () => {
    const ms = (iso: string) => Date.parse(iso);
    expect(msHastaLas(3, ms('2026-10-24T07:59:00Z'))).toBe(60_000);           // 2:59 en Bogotá
    expect(msHastaLas(3, ms('2026-10-24T08:00:00Z'))).toBe(24 * 3_600_000);   // justo las 3:00: la siguiente es mañana
    expect(msHastaLas(3, ms('2026-10-24T20:00:00Z'))).toBe(12 * 3_600_000);   // 15:00 en Bogotá
  });

  it('respalda la base cada noche a las 3:00 de Bogotá y sobrevive a un error', async () => {
    vi.setSystemTime(new Date('2026-10-24T07:58:00Z'));
    const respaldar = vi.fn().mockRejectedValueOnce(new Error('disco lleno')).mockResolvedValue({ ok: true });
    const avisos: string[] = [];
    const detener = iniciarTareasServidor({ respaldar, salud: salud(), avisar: (m) => avisos.push(m) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(respaldar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(respaldar).toHaveBeenCalledTimes(1);
    expect(avisos.join()).toContain('disco lleno');
    await vi.advanceTimersByTimeAsync(24 * 3_600_000);
    expect(respaldar).toHaveBeenCalledTimes(2);
    detener();
    await vi.advanceTimersByTimeAsync(48 * 3_600_000);
    expect(respaldar).toHaveBeenCalledTimes(2);
  });

  it('avisa que está vivo al arrancar y cada 5 minutos; si la base no contesta, avisa la falla', async () => {
    const avisoVida = { avisar: vi.fn(async (_ok: boolean) => {}) };
    let estado: 'ok' | 'error' = 'ok';
    const detener = iniciarTareasServidor({ respaldar: async () => ({}), avisoVida, salud: () => salud(estado)() });
    await vi.advanceTimersByTimeAsync(0);
    expect(avisoVida.avisar).toHaveBeenCalledTimes(1);
    expect(avisoVida.avisar).toHaveBeenLastCalledWith(true);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(avisoVida.avisar).toHaveBeenCalledTimes(2);
    estado = 'error';
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(avisoVida.avisar).toHaveBeenLastCalledWith(false);
    detener();
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(avisoVida.avisar).toHaveBeenCalledTimes(3);
  });

  it('un fallo de red del aviso de vida no tumba el servidor: se anota y se reintenta en 5 minutos', async () => {
    const avisoVida = { avisar: vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValue(undefined) };
    const avisos: string[] = [];
    const detener = iniciarTareasServidor({ respaldar: async () => ({}), avisoVida, salud: salud(), avisar: (m) => avisos.push(m) });
    await vi.advanceTimersByTimeAsync(0);
    expect(avisos.join()).toContain('sin red');
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(avisoVida.avisar).toHaveBeenCalledTimes(2);
    detener();
  });

  it('sin HEALTHCHECK_URL no hay aviso de vida', async () => {
    const detener = iniciarTareasServidor({ respaldar: async () => ({}), salud: salud() });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    detener();
  });
});
