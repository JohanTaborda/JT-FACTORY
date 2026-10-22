import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iniciarScheduler } from './scheduler';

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
});
