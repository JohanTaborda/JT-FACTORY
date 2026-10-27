import { describe, expect, it } from 'vitest';
import { ALERTAS, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { AJUSTE_SEGUIDOS, crearRecibirAvisoGithub, crearSeguimientoRepos } from './seguimiento-repos';

function montar(seguidos: string[] | null) {
  const almacen = new AlmacenMemoria();
  if (seguidos) almacen.ajustes[AJUSTE_SEGUIDOS] = seguidos;
  const publicador = new PublicadorMemoria();
  const deps = { almacen, publicador, reloj: new RelojFijo(), alertas: ALERTAS, nuevoId: ids() };
  const recibir = crearRecibirAvisoGithub({ procesar: crearProcesarEventoPr(deps), seguimiento: crearSeguimientoRepos(deps) });
  return { almacen, publicador, recibir };
}

describe('caso de uso: un aviso del webhook de GitHub', () => {
  it('de un repositorio que la fábrica no sigue: se ignora sin cambiar nada', () => {
    const { almacen, publicador, recibir } = montar(['johan/otro']);
    expect(recibir({ tipo: 'pr', pr: prRemoto() })).toEqual({ ignorado: 'johan/prueba' });
    expect(recibir({ tipo: 'ci', repo: 'johan/prueba', sha: 'aaa111', ci: 'rojo' })).toEqual({ ignorado: 'johan/prueba' });
    expect([almacen.prs, almacen.decisiones, almacen.eventos, almacen.actividad, publicador.mensajes]).toEqual([[], [], [], [], []]);
  });

  it('de un repositorio seguido: se procesa como siempre', () => {
    const { almacen, recibir } = montar(['johan/prueba']);
    expect(recibir({ tipo: 'pr', pr: prRemoto() })).toEqual({});
    expect(almacen.prs).toHaveLength(1);
    expect(almacen.decisiones).toHaveLength(1);
  });

  it('antes de la primera lista de repositorios se procesa todo (como antes)', () => {
    const { almacen, recibir } = montar(null);
    expect(recibir({ tipo: 'pr', pr: prRemoto() })).toEqual({});
    expect(almacen.prs).toHaveLength(1);
  });
});
