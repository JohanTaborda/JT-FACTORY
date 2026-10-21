import { describe, expect, it } from 'vitest';
import { ALERTAS, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, GitFalso, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { crearSincronizarGithub } from './sincronizar-github';

function montar() {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo();
  const git = new GitFalso();
  const procesar = crearProcesarEventoPr({ almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids() });
  return { almacen, publicador, git, sincronizar: crearSincronizarGithub({ git, almacen, reloj, procesar }) };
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
