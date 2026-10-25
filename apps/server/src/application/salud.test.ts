import { describe, expect, it } from 'vitest';
import { AlmacenMemoria } from '../../test/dobles';
import { crearSalud } from './salud';

describe('salud del servidor', () => {
  it('responde la versión y que la base contesta', () => {
    const salud = crearSalud({ almacen: new AlmacenMemoria(), version: '0.10.0' });
    expect(salud()).toEqual({ estado: 'ok', version: '0.10.0', base: 'ok' });
  });

  it('si la base no contesta, lo dice sin dar detalles del error', () => {
    const almacen = new AlmacenMemoria();
    almacen.roto = true;
    const r = crearSalud({ almacen, version: '0.10.0' })();
    expect(r).toEqual({ estado: 'error', version: '0.10.0', base: 'error' });
    expect(JSON.stringify(r)).not.toContain('base rota');
  });
});
