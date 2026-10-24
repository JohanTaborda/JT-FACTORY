import { describe, expect, it, vi } from 'vitest';
import { crearAvisoHealthchecks } from './healthchecks';

const URL_PING = 'https://hc-ping.com/uuid-de-prueba';
const respuesta = (status: number) => new Response(null, { status });

describe('aviso de vida a Healthchecks.io', () => {
  it('vivo: GET a la URL; con la base caída: GET a /fail, para que el correo llegue de inmediato', async () => {
    const pedir = vi.fn(async (_url: string, _opciones: RequestInit) => respuesta(200));
    const aviso = crearAvisoHealthchecks(URL_PING, pedir as unknown as typeof fetch);
    await aviso.avisar(true);
    await aviso.avisar(false);
    expect(pedir.mock.calls.map(([url]) => url)).toEqual([URL_PING, `${URL_PING}/fail`]);
    expect(pedir.mock.calls[0][1]).toMatchObject({ method: 'GET' });
    expect(pedir.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('una respuesta de error o un fallo de red se informan sin mostrar la URL', async () => {
    await expect(crearAvisoHealthchecks(URL_PING, async () => respuesta(500)).avisar(true)).rejects.toThrow(/500/);
    const sinRed = crearAvisoHealthchecks(URL_PING, async () => { throw new TypeError(`fetch failed ${URL_PING}`); });
    const error = await sinRed.avisar(true).catch((e: Error) => e);
    expect(String(error)).toContain('Healthchecks');
    expect(String(error)).not.toContain('uuid-de-prueba');
  });

  it('sin URL no hace nada', async () => {
    const pedir = vi.fn(async (_url: string, _opciones: RequestInit) => respuesta(200));
    await crearAvisoHealthchecks(undefined, pedir as unknown as typeof fetch).avisar(true);
    expect(pedir).not.toHaveBeenCalled();
  });
});
