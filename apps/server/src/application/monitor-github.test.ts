import { describe, expect, it } from 'vitest';
import { PublicadorMemoria } from '../../test/dobles';
import { crearMonitorGithub } from './monitor-github';

describe('monitor del token de GitHub (insignia del servidor)', () => {
  it('sin GITHUB_TOKEN: "sin_token" y sin dato de acceso', () => {
    const m = crearMonitorGithub({ publicador: new PublicadorMemoria(), tieneToken: false });
    expect(m.servidor()).toEqual({ github: 'sin_token', motivo: 'Falta GITHUB_TOKEN en el .env del servidor.' });
    expect(m.acceso()).toBeNull();
  });

  it('con token, "revisando" hasta la primera consulta', () => {
    const m = crearMonitorGithub({ publicador: new PublicadorMemoria(), tieneToken: true });
    expect(m.servidor()).toEqual({ github: 'revisando' });
  });

  it('cada cambio se publica como servidor.estado; si no cambia, no se repite', () => {
    const publicador = new PublicadorMemoria();
    const m = crearMonitorGithub({ publicador, tieneToken: true });
    m.actualizar({ estado: 'ok', huella: 'h1', vence: '2026-11-05T10:00' });
    expect(m.acceso()).toEqual({ estado: 'ok', huella: 'h1', vence: '2026-11-05T10:00' });
    expect(publicador.mensajes).toEqual([{ tipo: 'servidor.estado', servidor: { github: 'ok', tokenGithubVence: '2026-11-05T10:00' } }]);
    m.actualizar({ estado: 'ok', huella: 'h1', vence: '2026-11-05T10:00' });
    expect(publicador.mensajes).toHaveLength(1);

    m.actualizar({ estado: 'invalido', huella: 'h2' });
    expect(publicador.ultimo('servidor.estado')!.servidor).toEqual({ github: 'invalido', motivo: 'GitHub rechaza el token (401). Revisa GITHUB_TOKEN en el .env del servidor.' });

    m.actualizar({ estado: 'sin_acceso', huella: 'h2', sinAcceso: ['johan/b', 'johan/a'] });
    expect(publicador.ultimo('servidor.estado')!.servidor).toEqual({ github: 'sin_acceso', motivo: 'El token no puede leer johan/a, johan/b (403).' });
  });
});
