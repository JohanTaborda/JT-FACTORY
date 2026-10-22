import { describe, expect, it } from 'vitest';
import { ALERTAS, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, GitFalso, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { ErrorAccesoGit } from '../ports/git';
import { crearMonitorGithub } from './monitor-github';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { crearSincronizarGithub } from './sincronizar-github';

function montar() {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo();
  const git = new GitFalso();
  const procesar = crearProcesarEventoPr({ almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids() });
  const monitor = crearMonitorGithub({ publicador, tieneToken: true });
  return { almacen, publicador, git, monitor, sincronizar: crearSincronizarGithub({ git, almacen, reloj, procesar, monitor }) };
}

describe('caso de uso: sincronizar con GitHub (la consulta cada 5 minutos)', () => {
  it('pide los PRs de cada repositorio desde 6 semanas antes del lunes y los entrega al motor', async () => {
    const { almacen, git, sincronizar } = montar();
    git.repos = ['johan/prueba', 'johan/otra'];
    git.prs['johan/prueba'] = [prRemoto()];
    git.prs['johan/otra'] = [prRemoto({ repo: 'johan/otra', numero: 1, url: 'https://github.com/johan/otra/pull/1' })];
    expect(await sincronizar()).toEqual({ repos: 2, prs: 2, errores: [] });
    expect(git.pedidos.map((p) => p.desde)).toEqual(['2026-09-07T00:00', '2026-09-07T00:00']);
    expect(almacen.prs).toHaveLength(2);
    expect(almacen.decisiones).toHaveLength(2);
  });

  it('la primera vez (sin PRs guardados) no llena Actividad; las siguientes sí', async () => {
    const { almacen, git, sincronizar } = montar();
    git.repos = ['johan/prueba'];
    git.prs['johan/prueba'] = [prRemoto()];
    await sincronizar();
    expect(almacen.actividad).toEqual([]);
    git.prs['johan/prueba'] = [prRemoto(), prRemoto({ numero: 8, url: 'https://github.com/johan/prueba/pull/8' })];
    await sincronizar();
    expect(almacen.actividad.map((a) => a.texto)).toContain('PR #8 abierto en johan/prueba: «Agregar botón de exportar».');
  });

  it('un repositorio que falla no detiene a los demás', async () => {
    const { almacen, git, sincronizar } = montar();
    git.repos = ['johan/roto', 'johan/prueba'];
    git.falla.add('johan/roto');
    git.prs['johan/prueba'] = [prRemoto()];
    const r = await sincronizar();
    expect(r.errores).toEqual(['johan/roto: sin acceso a johan/roto']);
    expect(almacen.prs).toHaveLength(1);
  });
});

describe('caso de uso: sincronizar con GitHub · el token', () => {
  it('token que funciona: acceso "ok" con su huella y su vencimiento', async () => {
    const { git, monitor, sincronizar } = montar();
    git.repos = ['johan/prueba'];
    git.vence = '2026-11-05T10:00';
    await sincronizar();
    expect(monitor.acceso()).toEqual({ estado: 'ok', huella: 'h1', vence: '2026-11-05T10:00' });
    expect(monitor.servidor()).toMatchObject({ github: 'ok', tokenGithubVence: '2026-11-05T10:00' });
  });

  it('token inválido (401): no falla en silencio, queda "invalido" y lo dice el error', async () => {
    const { git, monitor, sincronizar, publicador } = montar();
    git.falloRepos = new ErrorAccesoGit('invalido', 401, 'GitHub rechaza el token (401).');
    expect(await sincronizar()).toEqual({ repos: 0, prs: 0, errores: ['GitHub rechaza el token (401).'] });
    expect(monitor.acceso()).toEqual({ estado: 'invalido', huella: 'h1' });
    expect(publicador.ultimo('servidor.estado')!.servidor.github).toBe('invalido');
  });

  it('un repositorio con 403: "sin_acceso" con la lista, y los demás se leen igual', async () => {
    const { almacen, git, monitor, sincronizar } = montar();
    git.repos = ['johan/cerrado', 'johan/prueba'];
    git.sinAcceso.add('johan/cerrado');
    git.prs['johan/prueba'] = [prRemoto()];
    const r = await sincronizar();
    expect(r.errores).toEqual(['johan/cerrado: GitHub no deja leer johan/cerrado (403).']);
    expect(almacen.prs).toHaveLength(1);
    expect(monitor.acceso()).toEqual({ estado: 'sin_acceso', huella: 'h1', sinAcceso: ['johan/cerrado'] });
  });

  it('un error de red no cambia lo que se sabe del token', async () => {
    const { git, monitor, sincronizar } = montar();
    git.repos = ['johan/prueba'];
    await sincronizar();
    git.falloRepos = new Error('sin red');
    await expect(sincronizar()).rejects.toThrow('sin red');
    expect(monitor.acceso()).toEqual({ estado: 'ok', huella: 'h1' });
  });
});
