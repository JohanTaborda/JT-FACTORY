import { describe, expect, it } from 'vitest';
import { ALERTAS, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { crearRevisarAlertas } from './revisar-alertas';

describe('caso de uso: revisar las alertas cada minuto', () => {
  it('con el paso del tiempo sube la prioridad y los contadores cambian de color, sin repetir avisos', () => {
    const almacen = new AlmacenMemoria();
    const publicador = new PublicadorMemoria();
    const reloj = new RelojFijo('2026-10-20T10:00');
    const deps = { almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids() };
    crearProcesarEventoPr(deps)({ tipo: 'pr', pr: prRemoto({ abierto: '2026-10-20T10:00' }) });
    const revisar = crearRevisarAlertas(deps);

    publicador.mensajes = [];
    revisar();
    expect(publicador.mensajes).toEqual([]);          // nada cambió

    reloj.fecha = '2026-10-22T10:01';                 // más de 2 días y más de 24 h esperando
    revisar();
    expect(publicador.tipos()).toEqual(['decision.actualizada', 'metricas.actualizadas']);
    expect(almacen.decisiones[0].prioridad).toBe('alta');
    expect(publicador.ultimo('metricas.actualizadas')!.niveles).toMatchObject({ prs: 'rojo', esperan: 'rojo' });

    publicador.mensajes = [];
    revisar();
    expect(publicador.mensajes).toEqual([]);
  });
});
