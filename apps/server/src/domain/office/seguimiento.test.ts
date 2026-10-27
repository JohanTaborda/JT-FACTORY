import { describe, expect, it } from 'vitest';
import { AHORA, ALERTAS, decision, ids, prGuardado } from '../../../test/datos';
import {
  avisarNoVistos, ELECCION_FUERA_DE_SEGUIMIENTO, entrarRepositorios, mismosRepositorios, motivoFueraDeSeguimiento, repositoriosQueCambian,
  repositoriosSeguidos, retirarRepositorios,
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

  it('dos listas son la misma situación si tienen los mismos repositorios, sin importar orden ni mayúsculas', () => {
    expect(mismosRepositorios(['johan/a', 'johan/b'], ['Johan/B', 'johan/a'])).toBe(true);
    expect(mismosRepositorios(['johan/a'], ['johan/a', 'johan/b'])).toBe(false);
    expect(mismosRepositorios([], [])).toBe(true);
  });
});

describe('repositorios que salen del seguimiento', () => {
  const estado = {
    prs: [
      prGuardado({ repo: 'johan/sale', numero: 1, url: url('johan/sale', 1), titulo: 'Abierto' }),
      prGuardado({ repo: 'johan/sale', numero: 2, url: url('johan/sale', 2), borrador: true }),
      prGuardado({ repo: 'johan/sale', numero: 3, url: url('johan/sale', 3), estado: 'fusionado', fusionado: '2026-10-19T12:00' }),
      prGuardado({ repo: 'johan/sale', numero: 4, url: url('johan/sale', 4), estado: 'cerrado', cerrado: '2026-10-19T12:00' }),
      prGuardado({ repo: 'johan/otro', numero: 5, url: url('johan/otro', 5) }),
      prGuardado({ repo: 'johan/queda', numero: 1, url: url('johan/queda', 1) }),
    ],
    decisiones: [
      decision({ id: 'd-sale', titulo: 'PR #1: Abierto', prUrl: url('johan/sale', 1) }),
      decision({ id: 'd-archivada', prUrl: url('johan/sale', 2), estado: 'archivada', resueltaEn: '2026-10-19T12:00' }),
      decision({ id: 'd-otro', prUrl: url('johan/otro', 5) }),
      decision({ id: 'd-queda', prUrl: url('johan/queda', 1) }),
    ],
  };

  it('cierra sus tarjetas pendientes una por una, cada una con el motivo de su repositorio; las demás no se tocan', () => {
    const c = retirarRepositorios(estado, ['johan/sale', 'johan/otro'], ctx);
    expect(c.decisiones).toEqual([
      { ...estado.decisiones[0], estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resueltaEn: AHORA, resultado: motivoFueraDeSeguimiento('johan/sale') },
      { ...estado.decisiones[2], estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resueltaEn: AHORA, resultado: motivoFueraDeSeguimiento('johan/otro') },
    ]);
    expect(motivoFueraDeSeguimiento('johan/sale')).toBe('El repositorio johan/sale ya no está en el seguimiento de la fábrica.');
    expect(c.mensajes).toContainEqual({
      tipo: 'decision.resuelta', id: 'd-sale', estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO,
      resultado: motivoFueraDeSeguimiento('johan/sale'), resueltaEn: AHORA,
    });
  });

  it('retira sus PRs abiertos (también los borradores); los fusionados y cerrados quedan como historia', () => {
    const c = retirarRepositorios(estado, ['johan/sale'], ctx);
    expect(c.retirados).toEqual([
      { repo: 'johan/sale', numero: 1, url: url('johan/sale', 1) },
      { repo: 'johan/sale', numero: 2, url: url('johan/sale', 2) },
    ]);
    expect(c.prs).toEqual([]);
    expect(c.mensajes).toContainEqual({ tipo: 'prs.retirados', urls: [url('johan/sale', 1), url('johan/sale', 2)] });
  });

  it('uno solo: una línea discreta con su nombre, y la lista en sus datos', () => {
    const c = retirarRepositorios(estado, ['johan/sale'], ctx);
    const linea = { fecha: AHORA, areaId: 'devsecops', texto: 'Repositorio johan/sale fuera de seguimiento', repositorios: ['johan/sale'] };
    expect(c.actividad).toEqual([linea]);
    expect(c.mensajes).toContainEqual({ tipo: 'notificacion', areaId: 'devsecops', texto: linea.texto, repositorios: ['johan/sale'] });
  });

  it('varios: una sola línea "N repositorios fuera de seguimiento" con todos los nombres', () => {
    const c = retirarRepositorios(estado, ['johan/sale', 'johan/otro', 'johan/vacio'], ctx);
    expect(c.actividad).toEqual([{
      fecha: AHORA, areaId: 'devsecops', texto: '3 repositorios fuera de seguimiento', repositorios: ['johan/sale', 'johan/otro', 'johan/vacio'],
    }]);
    expect(c.mensajes.filter((m) => m.tipo === 'notificacion')).toHaveLength(1);
  });

  it('un repositorio sin PRs abiertos ni tarjetas solo deja el hito', () => {
    const c = retirarRepositorios(estado, ['johan/vacio'], ctx);
    expect(c.decisiones).toEqual([]);
    expect(c.retirados).toEqual([]);
    expect(c.mensajes.map((m) => m.tipo)).toEqual(['notificacion']);
  });
});

describe('repositorios que entran (o vuelven) al seguimiento', () => {
  it('uno solo: una línea con su nombre', () => {
    const c = entrarRepositorios(['johan/nuevo'], ctx);
    expect(c.actividad).toEqual([{ fecha: AHORA, areaId: 'devsecops', texto: 'Repositorio johan/nuevo en seguimiento', repositorios: ['johan/nuevo'] }]);
    expect(c.mensajes).toEqual([{ tipo: 'notificacion', areaId: 'devsecops', texto: 'Repositorio johan/nuevo en seguimiento', repositorios: ['johan/nuevo'] }]);
  });

  it('varios: una sola línea "N repositorios en seguimiento"', () => {
    const c = entrarRepositorios(['johan/a', 'johan/b'], ctx);
    expect(c.actividad).toEqual([{ fecha: AHORA, areaId: 'devsecops', texto: '2 repositorios en seguimiento', repositorios: ['johan/a', 'johan/b'] }]);
  });
});

describe('repositorios de GITHUB_REPOS que el token no ve', () => {
  it('uno solo: una línea con su nombre', () => {
    expect(avisarNoVistos(['johan/privado'], ctx).actividad).toEqual([{
      fecha: AHORA, areaId: 'devsecops', texto: 'GITHUB_REPOS: el token no ve johan/privado; no se sigue', repositorios: ['johan/privado'],
    }]);
  });

  it('varios: una sola línea con el número y la lista', () => {
    const c = avisarNoVistos(['johan/x', 'johan/y'], ctx);
    expect(c.actividad).toEqual([{
      fecha: AHORA, areaId: 'devsecops', texto: 'GITHUB_REPOS: el token no ve 2 repositorios; no se siguen', repositorios: ['johan/x', 'johan/y'],
    }]);
    expect(c.mensajes).toEqual([{ tipo: 'notificacion', areaId: 'devsecops', texto: c.actividad[0].texto, repositorios: ['johan/x', 'johan/y'] }]);
  });
});
