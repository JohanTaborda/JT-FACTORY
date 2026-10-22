import { describe, expect, it } from 'vitest';
import { ALERTAS, AHORA, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearProcesarEventoPr } from './procesar-evento-pr';

function montar() {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const procesar = crearProcesarEventoPr({ almacen, publicador, reloj: new RelojFijo(), alertas: ALERTAS, nuevoId: ids() });
  return { almacen, publicador, procesar };
}

describe('caso de uso: procesar un evento de PR', () => {
  it('PR abierto: guarda PR, decisión, Actividad y el evento; publica los cambios y las métricas', () => {
    const { almacen, publicador, procesar } = montar();
    procesar({ tipo: 'pr', pr: prRemoto() });
    expect(almacen.prs).toHaveLength(1);
    expect(almacen.decisiones.map((d) => d.estado)).toEqual(['pendiente']);
    expect(almacen.actividad.map((a) => a.texto)).toEqual([
      'Llegó a la bandeja: PR #7: Agregar botón de exportar',
      'PR #7 abierto en johan/prueba: «Agregar botón de exportar».',
    ]);
    expect(almacen.actividad.every((a) => a.id)).toBe(true);
    expect(almacen.eventos).toEqual([{ tipo: 'github.pr', payload: { tipo: 'pr', pr: prRemoto() }, fecha: AHORA }]);
    expect(publicador.tipos()).toEqual(['pr.actualizado', 'decision.nueva', 'notificacion', 'metricas.actualizadas']);
    const m = publicador.ultimo('metricas.actualizadas')!;
    expect(m.metricas).toMatchObject({ prsPorRevisar: 1, esperanAJohan: 1, entregadoSemana: 0 });
    expect(m.niveles).toMatchObject({ prs: null, esperan: 'ambar' });
  });

  it('al fusionar: Entregado sube, la tarjeta se cierra y Esperan a Johan baja', () => {
    const { almacen, publicador, procesar } = montar();
    procesar({ tipo: 'pr', pr: prRemoto() });
    procesar({ tipo: 'pr', pr: prRemoto({ estado: 'fusionado', fusionado: AHORA }) });
    expect(almacen.decisiones[0]).toMatchObject({ estado: 'cerrada', eleccion: 'fusionado_en_github', resultado: 'Fusionado en GitHub.' });
    expect(publicador.ultimo('metricas.actualizadas')!.metricas).toMatchObject({ prsPorRevisar: 0, entregadoSemana: 1, esperanAJohan: 0 });
  });

  it('un evento repetido no guarda ni publica nada', () => {
    const { almacen, publicador, procesar } = montar();
    procesar({ tipo: 'pr', pr: prRemoto() });
    const [guardados, publicados] = [almacen.guardados, publicador.mensajes.length];
    procesar({ tipo: 'pr', pr: prRemoto() });
    expect([almacen.guardados, publicador.mensajes.length]).toEqual([guardados, publicados]);
  });

  it('en la primera sincronización no llena Actividad ni avisa', () => {
    const { almacen, publicador, procesar } = montar();
    procesar({ tipo: 'pr', pr: prRemoto() }, { inicial: true });
    expect(almacen.actividad).toEqual([]);
    expect(publicador.tipos()).not.toContain('notificacion');
  });
});
