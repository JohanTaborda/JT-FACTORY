import { describe, expect, it } from 'vitest';
import { AHORA, ALERTAS, decision, ids, prGuardado } from '../../../test/datos';
import {
  ELECCION_FUERA_DE_SEGUIMIENTO, entrarRepositorio, motivoFueraDeSeguimiento, repositoriosQueCambian, repositoriosSeguidos,
  retirarRepositorio,
} from './seguimiento';

const ctx = { ahora: AHORA, alertas: ALERTAS, nuevoId: ids() };
const url = (repo: string, n: number) => `https://github.com/${repo}/pull/${n}`;

describe('repositorios seguidos (GITHUB_REPOS)', () => {
  it('sin lista se siguen todos los que ve el token', () => {
    expect(repositoriosSeguidos(['johan/a', 'johan/b'], [])).toEqual({ seguidos: ['johan/a', 'johan/b'], noVistos: [] });
  });

  it('con lista, solo los de la lista que el token ve; los que no ve se avisan', () => {
    expect(repositoriosSeguidos(['johan/a', 'johan/b', 'johan/publico'], ['johan/b', 'johan/privado']))
      .toEqual({ seguidos: ['johan/b'], noVistos: ['johan/privado'] });
  });

  it('los nombres se comparan sin distinguir mayúsculas y se conserva el de GitHub', () => {
    expect(repositoriosSeguidos(['Johan/Registro_vehiculos'], ['johan/registro_vehiculos']))
      .toEqual({ seguidos: ['Johan/Registro_vehiculos'], noVistos: [] });
  });
});

describe('repositorios que salen y que entran', () => {
  it('compara los que se seguían con los de ahora', () => {
    expect(repositoriosQueCambian(['johan/a', 'johan/b'], ['johan/b', 'johan/c'])).toEqual({ salen: ['johan/a'], entran: ['johan/c'] });
    expect(repositoriosQueCambian(['johan/a'], ['Johan/A'])).toEqual({ salen: [], entran: [] });
  });
});

describe('un repositorio sale del seguimiento', () => {
  const estado = {
    prs: [
      prGuardado({ repo: 'johan/sale', numero: 1, url: url('johan/sale', 1), titulo: 'Abierto' }),
      prGuardado({ repo: 'johan/sale', numero: 2, url: url('johan/sale', 2), borrador: true }),
      prGuardado({ repo: 'johan/sale', numero: 3, url: url('johan/sale', 3), estado: 'fusionado', fusionado: '2026-10-19T12:00' }),
      prGuardado({ repo: 'johan/sale', numero: 4, url: url('johan/sale', 4), estado: 'cerrado', cerrado: '2026-10-19T12:00' }),
      prGuardado({ repo: 'johan/queda', numero: 1, url: url('johan/queda', 1) }),
    ],
    decisiones: [
      decision({ id: 'd-sale', titulo: 'PR #1: Abierto', prUrl: url('johan/sale', 1) }),
      decision({ id: 'd-archivada', prUrl: url('johan/sale', 2), estado: 'archivada', resueltaEn: '2026-10-19T12:00' }),
      decision({ id: 'd-queda', prUrl: url('johan/queda', 1) }),
    ],
  };

  it('cierra sus tarjetas pendientes con el motivo en el historial; las demás no se tocan', () => {
    const c = retirarRepositorio(estado, 'johan/sale', ctx);
    expect(c.decisiones).toEqual([{
      ...estado.decisiones[0], estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resueltaEn: AHORA,
      resultado: 'El repositorio johan/sale ya no está en el seguimiento de la fábrica.',
    }]);
    expect(motivoFueraDeSeguimiento('johan/sale')).toBe('El repositorio johan/sale ya no está en el seguimiento de la fábrica.');
    expect(c.mensajes).toContainEqual({
      tipo: 'decision.resuelta', id: 'd-sale', estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO,
      resultado: motivoFueraDeSeguimiento('johan/sale'), resueltaEn: AHORA,
    });
  });

  it('retira sus PRs abiertos (también los borradores); los fusionados y cerrados quedan como historia', () => {
    const c = retirarRepositorio(estado, 'johan/sale', ctx);
    expect(c.retirados).toEqual([
      { repo: 'johan/sale', numero: 1, url: url('johan/sale', 1) },
      { repo: 'johan/sale', numero: 2, url: url('johan/sale', 2) },
    ]);
    expect(c.prs).toEqual([]);
    expect(c.mensajes).toContainEqual({ tipo: 'prs.retirados', urls: [url('johan/sale', 1), url('johan/sale', 2)] });
  });

  it('deja un hito discreto en Actividad (sin etiqueta)', () => {
    const c = retirarRepositorio(estado, 'johan/sale', ctx);
    expect(c.actividad).toEqual([{ fecha: AHORA, areaId: 'devsecops', texto: 'Repositorio johan/sale fuera de seguimiento' }]);
    expect(c.mensajes).toContainEqual({ tipo: 'notificacion', areaId: 'devsecops', texto: 'Repositorio johan/sale fuera de seguimiento' });
  });

  it('un repositorio sin PRs abiertos ni tarjetas solo deja el hito', () => {
    const c = retirarRepositorio(estado, 'johan/vacio', ctx);
    expect(c.decisiones).toEqual([]);
    expect(c.retirados).toEqual([]);
    expect(c.mensajes.map((m) => m.tipo)).toEqual(['notificacion']);
  });
});

describe('un repositorio entra (o vuelve) al seguimiento', () => {
  it('un solo hito discreto', () => {
    const c = entrarRepositorio('johan/nuevo', ctx);
    expect(c.actividad).toEqual([{ fecha: AHORA, areaId: 'devsecops', texto: 'Repositorio johan/nuevo en seguimiento' }]);
    expect(c.mensajes).toEqual([{ tipo: 'notificacion', areaId: 'devsecops', texto: 'Repositorio johan/nuevo en seguimiento' }]);
  });
});
