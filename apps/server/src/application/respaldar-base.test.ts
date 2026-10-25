import { describe, expect, it } from 'vitest';
import { ALERTAS, ids } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo, RespaldosFalsos } from '../../test/dobles';
import { crearRespaldarBase } from './respaldar-base';
import { crearRevisarAlertas } from './revisar-alertas';

function montar() {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo('2026-10-22T03:00');
  const respaldos = new RespaldosFalsos();
  const deps = { almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids() };
  const revisar = crearRevisarAlertas(deps, { acceso: () => null });
  const respaldar = crearRespaldarBase({ ...deps, respaldos }, revisar);
  return { almacen, publicador, reloj, respaldos, respaldar };
}

describe('respaldo nocturno', () => {
  it('crea la copia del día, deja solo las últimas 7 y no escribe en Actividad cuando todo sale bien', async () => {
    const m = montar();
    m.respaldos.archivos = Array.from({ length: 7 }, (_, i) => `fabrica-2026-10-${String(i + 15).padStart(2, '0')}.db`);
    await m.respaldar();
    expect(m.respaldos.archivos).toContain('fabrica-2026-10-22.db');
    expect(m.respaldos.archivos).not.toContain('fabrica-2026-10-15.db');
    expect(m.respaldos.archivos).toHaveLength(7);
    expect(m.almacen.actividad).toEqual([]);
    expect(m.almacen.leerAjuste('respaldo')).toEqual({ fallosSeguidos: 0, ultimo: { fecha: '2026-10-22T03:00', ok: true, archivo: 'fabrica-2026-10-22.db' } });
  });

  it('una noche fallida deja un hito en Actividad, sin tarjeta; la segunda seguida trae la alerta', async () => {
    const m = montar();
    m.respaldos.falla = new Error('disco lleno');
    await m.respaldar();
    expect(m.almacen.actividad).toHaveLength(1);
    expect(m.almacen.actividad[0]).toMatchObject({ areaId: 'devsecops', etiqueta: 'IMPORTANTE' });
    expect(m.almacen.actividad[0].texto).toContain('disco lleno');
    expect(m.publicador.ultimo('notificacion')).toMatchObject({ areaId: 'devsecops', etiqueta: 'IMPORTANTE' });
    expect(m.almacen.decisiones).toEqual([]);

    m.reloj.fecha = '2026-10-23T03:00';
    await m.respaldar();
    const alerta = m.almacen.decisiones.find((d) => d.alerta?.clave === 'respaldo_nocturno');
    expect(alerta).toMatchObject({ estado: 'pendiente', prioridad: 'alta', titulo: 'El respaldo nocturno de la base falló 2 noches seguidas' });
    expect(m.publicador.tipos()).toContain('decision.nueva');
  });

  it('el siguiente respaldo que funciona cierra la alerta con el motivo', async () => {
    const m = montar();
    m.respaldos.falla = new Error('disco lleno');
    await m.respaldar();
    m.reloj.fecha = '2026-10-23T03:00';
    await m.respaldar();
    m.respaldos.falla = null;
    m.reloj.fecha = '2026-10-24T03:00';
    await m.respaldar();
    const alerta = m.almacen.decisiones.find((d) => d.alerta?.clave === 'respaldo_nocturno');
    expect(alerta).toMatchObject({ estado: 'cerrada', resultado: 'El respaldo nocturno volvió a funcionar.' });
  });

  it('si la rotación falla, la noche cuenta como fallida aunque la copia exista', async () => {
    const m = montar();
    m.respaldos.archivos = Array.from({ length: 8 }, (_, i) => `fabrica-2026-10-${String(i + 10).padStart(2, '0')}.db`);
    m.respaldos.fallaBorrar = new Error('permiso denegado');
    await m.respaldar();
    expect(m.almacen.leerAjuste('respaldo')).toMatchObject({ fallosSeguidos: 1 });
    expect(m.almacen.actividad[0].texto).toContain('permiso denegado');
  });
});
