import { describe, expect, it } from 'vitest';
import { ALERTAS } from '../../test/datos';
import { alertaRespaldo, estadoTrasRespaldo, nombreRespaldo, respaldosABorrar } from './respaldos';

describe('respaldo nocturno de la base', () => {
  it('cada respaldo lleva la fecha de Bogotá en el nombre', () => {
    expect(nombreRespaldo('2026-10-24T03:00')).toBe('fabrica-2026-10-24.db');
  });

  it('conserva los últimos 7 y nunca toca archivos que no son respaldos nocturnos', () => {
    const noches = Array.from({ length: 10 }, (_, i) => `fabrica-2026-10-${String(i + 10).padStart(2, '0')}.db`);
    const otros = ['predespliegue-v0.10.0.db', 'notas.txt', 'fabrica-2026-10-01.db.parcial'];
    expect(respaldosABorrar([...otros, ...noches.toReversed()])).toEqual(['fabrica-2026-10-12.db', 'fabrica-2026-10-11.db', 'fabrica-2026-10-10.db']);
    expect(respaldosABorrar(noches.slice(0, 7))).toEqual([]);
    expect(respaldosABorrar(noches, 3)).toHaveLength(7);
  });

  it('cuenta las noches fallidas seguidas desde la primera, y un éxito las reinicia', () => {
    const f1 = estadoTrasRespaldo(null, { fecha: '2026-10-22T03:00', ok: false, error: 'disco lleno' });
    expect(f1).toEqual({ fallosSeguidos: 1, primerFallo: '2026-10-22T03:00', ultimo: { fecha: '2026-10-22T03:00', ok: false, error: 'disco lleno' } });
    const f2 = estadoTrasRespaldo(f1, { fecha: '2026-10-23T03:00', ok: false, error: 'disco lleno' });
    expect(f2).toMatchObject({ fallosSeguidos: 2, primerFallo: '2026-10-22T03:00' });
    const ok = estadoTrasRespaldo(f2, { fecha: '2026-10-24T03:00', ok: true, archivo: 'fabrica-2026-10-24.db' });
    expect(ok).toEqual({ fallosSeguidos: 0, ultimo: { fecha: '2026-10-24T03:00', ok: true, archivo: 'fabrica-2026-10-24.db' } });
  });

  it('la alerta llega a la bandeja tras 2 noches fallidas seguidas; una sola no basta', () => {
    const f1 = estadoTrasRespaldo(null, { fecha: '2026-10-22T03:00', ok: false, error: 'disco lleno' });
    expect(alertaRespaldo(f1, ALERTAS)).toBeNull();
    const f2 = estadoTrasRespaldo(f1, { fecha: '2026-10-23T03:00', ok: false, error: 'disco lleno' });
    expect(alertaRespaldo(f2, ALERTAS)).toMatchObject({
      clave: 'respaldo_nocturno',
      condicion: 'desde:2026-10-22T03:00',
      titulo: 'El respaldo nocturno de la base falló 2 noches seguidas',
      prioridad: 'alta',
      areaOrigenId: 'devsecops',
    });
    expect(alertaRespaldo(f2, ALERTAS)?.contexto).toContain('disco lleno');
    // La tercera noche actualiza la misma alerta (misma condición), no crea otra.
    const f3 = estadoTrasRespaldo(f2, { fecha: '2026-10-24T03:00', ok: false, error: 'disco lleno' });
    expect(alertaRespaldo(f3, ALERTAS)).toMatchObject({ condicion: 'desde:2026-10-22T03:00', titulo: 'El respaldo nocturno de la base falló 3 noches seguidas' });
    expect(alertaRespaldo(estadoTrasRespaldo(f3, { fecha: '2026-10-25T03:00', ok: true, archivo: 'x' }), ALERTAS)).toBeNull();
  });
});
