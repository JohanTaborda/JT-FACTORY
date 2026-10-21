import { describe, expect, it } from 'vitest';
import { ALERTAS, AHORA, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { crearResolverDecision } from './resolver-decision';

function montar() {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const deps = { almacen, publicador, reloj: new RelojFijo(), alertas: ALERTAS, nuevoId: ids() };
  const procesar = crearProcesarEventoPr(deps);
  procesar({ tipo: 'pr', pr: prRemoto() });
  publicador.mensajes = [];
  return { almacen, publicador, procesar, resolver: crearResolverDecision(deps) };
}

describe('caso de uso: resolver una decisión', () => {
  it('Archivar quita la tarjeta y deja de contar en Esperan a Johan; el PR sigue por revisar', () => {
    const { almacen, publicador, resolver } = montar();
    expect(resolver('d-1', 'archivar')).toEqual({ ok: true });
    expect(almacen.decisiones[0]).toMatchObject({ estado: 'archivada', eleccion: 'archivar', resueltaEn: AHORA });
    expect(publicador.tipos()).toEqual(['decision.resuelta', 'metricas.actualizadas']);
    expect(publicador.mensajes[0]).toEqual({ tipo: 'decision.resuelta', id: 'd-1', eleccion: 'archivar', accion: 'archivar' });
    expect(publicador.ultimo('metricas.actualizadas')!.metricas).toMatchObject({ esperanAJohan: 0, prsPorRevisar: 1 });
    expect(almacen.eventos.at(-1)).toMatchObject({ tipo: 'decision.resuelta', payload: { id: 'd-1', opcionId: 'archivar', accion: 'archivar' } });
  });

  it('la tarjeta archivada vuelve si el PR recibe commits nuevos', () => {
    const { almacen, resolver, procesar } = montar();
    resolver('d-1', 'archivar');
    procesar({ tipo: 'pr', pr: prRemoto({ sha: 'nuevo' }) });
    expect(almacen.decisiones.filter((d) => d.estado === 'pendiente')).toHaveLength(1);
  });

  it('Fusionar no está disponible: el token es de solo lectura y se fusiona en GitHub', () => {
    const { almacen, resolver } = montar();
    expect(resolver('d-1', 'fusionar')).toMatchObject({ ok: false, codigo: 'no_disponible', fase: 11 });
    expect(almacen.decisiones[0].estado).toBe('pendiente');
  });

  it('rechaza decisiones que no existen, ya resueltas u opciones inválidas', () => {
    const { resolver } = montar();
    expect(resolver('nada', 'archivar')).toMatchObject({ ok: false, codigo: 'no_existe' });
    expect(resolver('d-1', 'inventada')).toMatchObject({ ok: false, codigo: 'opcion_invalida' });
    resolver('d-1', 'archivar');
    expect(resolver('d-1', 'archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
  });
});
