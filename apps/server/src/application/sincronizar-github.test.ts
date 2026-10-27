import { describe, expect, it } from 'vitest';
import { AHORA, ALERTAS, decision, ids, prGuardado, prRemoto } from '../../test/datos';
import { AlmacenMemoria, GitFalso, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import type { PrRemoto } from '../domain/office/engine';
import { ErrorAccesoGit } from '../ports/git';
import { crearMonitorGithub } from './monitor-github';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { AJUSTE_SEGUIDOS, crearSeguimientoRepos } from './seguimiento-repos';
import { crearSincronizarGithub } from './sincronizar-github';
import { contadores } from './consultar-metricas';
import { crearRevisarAlertas } from './revisar-alertas';

/** `lista`: GITHUB_REPOS (vacía: se siguen todos los que ve el token). */
function montar(lista: string[] = []) {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo();
  const git = new GitFalso();
  const deps = { almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids() };
  const procesar = crearProcesarEventoPr(deps);
  const seguimiento = crearSeguimientoRepos(deps);
  const monitor = crearMonitorGithub({ publicador, tieneToken: true });
  return {
    deps, almacen, publicador, git, monitor, seguimiento,
    sincronizar: crearSincronizarGithub({ git, almacen, reloj, procesar, monitor, seguimiento, lista }),
  };
}

describe('caso de uso: sincronizar con GitHub (la consulta cada 5 minutos)', () => {
  it('pide los PRs de cada repositorio desde 6 semanas antes del lunes y los entrega al motor', async () => {
    const { almacen, git, sincronizar } = montar();
    git.repos = ['johan/prueba', 'johan/otra'];
    git.prs['johan/prueba'] = [prRemoto()];
    git.prs['johan/otra'] = [prRemoto({ repo: 'johan/otra', numero: 1, url: 'https://github.com/johan/otra/pull/1' })];
    expect(await sincronizar()).toEqual({ repos: 2, prs: 2, errores: [], avisos: [] });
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

describe('caso de uso: sincronizar con GitHub · el token', () => {
  it('token que funciona: acceso "ok" con su huella y su vencimiento', async () => {
    const { git, monitor, sincronizar } = montar();
    git.repos = ['johan/prueba'];
    git.vence = '2026-11-05T10:00';
    await sincronizar();
    expect(monitor.acceso()).toEqual({ estado: 'ok', huella: 'h1', vence: '2026-11-05T10:00' });
    expect(monitor.servidor()).toMatchObject({ github: 'ok', tokenGithubVence: '2026-11-05T10:00' });
  });

  it('token inválido (401): no falla en silencio, queda "invalido" y lo dice el error', async () => {
    const { git, monitor, sincronizar, publicador } = montar();
    git.falloRepos = new ErrorAccesoGit('invalido', 401, 'GitHub rechaza el token (401).');
    expect(await sincronizar()).toEqual({ repos: 0, prs: 0, errores: ['GitHub rechaza el token (401).'] });
    expect(monitor.acceso()).toEqual({ estado: 'invalido', huella: 'h1' });
    expect(publicador.ultimo('servidor.estado')!.servidor.github).toBe('invalido');
  });

  it('un repositorio con 403: "sin_acceso" con la lista, y los demás se leen igual', async () => {
    const { almacen, git, monitor, sincronizar } = montar();
    git.repos = ['johan/cerrado', 'johan/prueba'];
    git.sinAcceso.add('johan/cerrado');
    git.prs['johan/prueba'] = [prRemoto()];
    const r = await sincronizar();
    expect(r.errores).toEqual(['johan/cerrado: GitHub no deja leer johan/cerrado (403).']);
    expect(almacen.prs).toHaveLength(1);
    expect(monitor.acceso()).toEqual({ estado: 'sin_acceso', huella: 'h1', sinAcceso: ['johan/cerrado'] });
  });

  it('un error de red no cambia lo que se sabe del token', async () => {
    const { git, monitor, sincronizar } = montar();
    git.repos = ['johan/prueba'];
    await sincronizar();
    git.falloRepos = new Error('sin red');
    await expect(sincronizar()).rejects.toThrow('sin red');
    expect(monitor.acceso()).toEqual({ estado: 'ok', huella: 'h1' });
  });
});

// ---------------------------------------------------------------------------------------
// Repositorios que entran y salen del seguimiento
// ---------------------------------------------------------------------------------------

const urlPr = (repo: string, n: number) => `https://github.com/${repo}/pull/${n}`;
const delRepo = (repo: string, numero: number, cambios: Partial<PrRemoto> = {}) => prRemoto({ repo, numero, url: urlPr(repo, numero), ...cambios });

/** Primera consulta con dos repositorios: johan/prueba (un PR abierto y uno fusionado esta semana) y johan/queda. */
async function conDosRepos(lista: string[] = []) {
  const m = montar(lista);
  m.git.repos = ['johan/prueba', 'johan/queda'];
  m.git.prs['johan/prueba'] = [delRepo('johan/prueba', 7), delRepo('johan/prueba', 8, { estado: 'fusionado', fusionado: '2026-10-19T12:00' })];
  m.git.prs['johan/queda'] = [delRepo('johan/queda', 1)];
  await m.sincronizar();
  return m;
}

/** La tarjeta "Revisar PR" más reciente de un PR. */
const tarjetaDe = (almacen: AlmacenMemoria, url: string) =>
  almacen.decisiones.filter((d) => d.prUrl === url).sort((a, b) => b.creada.localeCompare(a.creada) || b.id.localeCompare(a.id))[0];
const textos = (almacen: AlmacenMemoria) => almacen.actividad.map((a) => a.texto);

describe('caso de uso: un repositorio sale del seguimiento', () => {
  it('cierra sus tarjetas con el motivo, retira sus PRs abiertos y deja el hito; los fusionados siguen contando', async () => {
    const m = await conDosRepos();
    expect(contadores(m.almacen, AHORA, ALERTAS).metricas).toMatchObject({ prsPorRevisar: 2, entregadoSemana: 1 });
    m.git.repos = ['johan/queda'];
    await m.sincronizar();

    expect(m.almacen.prs.map((p) => `${p.repo}#${p.numero}`).sort()).toEqual(['johan/prueba#8', 'johan/queda#1']);
    expect(tarjetaDe(m.almacen, urlPr('johan/prueba', 7))).toMatchObject({
      estado: 'cerrada', eleccion: 'fuera_de_seguimiento', titulo: 'PR #7: Agregar botón de exportar',
      resultado: 'El repositorio johan/prueba ya no está en el seguimiento de la fábrica.',
    });
    expect(tarjetaDe(m.almacen, urlPr('johan/queda', 1)).estado).toBe('pendiente');
    expect(contadores(m.almacen, AHORA, ALERTAS).metricas).toMatchObject({ prsPorRevisar: 1, entregadoSemana: 1, esperanAJohan: 1 });
    expect(textos(m.almacen)).toContain('Repositorio johan/prueba fuera de seguimiento');
    expect(m.publicador.ultimo('prs.retirados')).toEqual({ tipo: 'prs.retirados', urls: [urlPr('johan/prueba', 7)] });
    expect(m.almacen.ajustes[AJUSTE_SEGUIDOS]).toEqual(['johan/queda']);
    expect(m.almacen.eventos.find((e) => e.tipo === 'github.repositorios_fuera')?.payload).toMatchObject({ repos: ['johan/prueba'] });
  });

  it('la alerta de PRs estancados se recalcula y, si ya no queda ninguno, se cierra con su motivo', async () => {
    const m = montar();
    const revisar = crearRevisarAlertas(m.deps, m.monitor);
    m.git.repos = ['johan/prueba', 'johan/otra'];
    m.git.prs['johan/prueba'] = [delRepo('johan/prueba', 7, { abierto: '2026-10-15T09:00' })];
    await m.sincronizar();
    revisar();
    const alerta = () => m.almacen.decisiones.find((d) => d.alerta?.clave === 'prs_estancados')!;
    expect(alerta().estado).toBe('pendiente');
    m.git.repos = ['johan/otra'];
    await m.sincronizar();
    revisar();
    expect(alerta()).toMatchObject({ estado: 'cerrada', resultado: expect.stringContaining('su repositorio salió del seguimiento') });
  });

  it('pasa una sola vez: la consulta siguiente no repite el hito', async () => {
    const m = await conDosRepos();
    m.git.repos = ['johan/queda'];
    await m.sincronizar();
    await m.sincronizar();
    expect(textos(m.almacen).filter((t) => t.includes('fuera de seguimiento'))).toHaveLength(1);
  });

  it('la primera vez con esta regla, los repositorios de los PRs guardados cuentan como seguidos (sin hitos de entrada)', async () => {
    const m = montar();
    m.almacen.prs = [prGuardado({ repo: 'johan/vieja', numero: 3, url: urlPr('johan/vieja', 3) })];
    m.almacen.decisiones = [decision({ id: 'vieja', prUrl: urlPr('johan/vieja', 3) })];
    m.git.repos = ['johan/prueba'];
    m.git.prs['johan/prueba'] = [delRepo('johan/prueba', 7)];
    await m.sincronizar();
    expect(m.almacen.prs.map((p) => p.repo)).toEqual(['johan/prueba']);
    expect(tarjetaDe(m.almacen, urlPr('johan/vieja', 3)).eleccion).toBe('fuera_de_seguimiento');
    expect(textos(m.almacen).filter((t) => t.startsWith('Repositorio'))).toEqual(['Repositorio johan/vieja fuera de seguimiento']);
    expect(m.almacen.ajustes[AJUSTE_SEGUIDOS]).toEqual(['johan/prueba']);
  });
});

describe('caso de uso: un repositorio entra o vuelve al seguimiento', () => {
  it('vuelve como la primera sincronización: sus PRs abiertos cuentan con tarjeta nueva, sin hitos viejos y con un solo hito', async () => {
    const m = await conDosRepos();
    m.git.repos = ['johan/queda'];
    await m.sincronizar();
    const antes = m.almacen.actividad.length;
    m.git.repos = ['johan/prueba', 'johan/queda'];
    await m.sincronizar();

    expect(m.almacen.prs.find((p) => p.repo === 'johan/prueba' && p.numero === 7)?.estado).toBe('abierto');
    expect(tarjetaDe(m.almacen, urlPr('johan/prueba', 7)).estado).toBe('pendiente');
    expect(contadores(m.almacen, AHORA, ALERTAS).metricas).toMatchObject({ prsPorRevisar: 2, entregadoSemana: 1 });
    expect(textos(m.almacen).slice(0, m.almacen.actividad.length - antes)).toEqual(['Repositorio johan/prueba en seguimiento']);
    expect(m.almacen.ajustes[AJUSTE_SEGUIDOS]).toEqual(['johan/prueba', 'johan/queda']);
  });

  it('un repositorio nuevo entra igual: sus tarjetas, sin llenar Actividad con sus PRs viejos', async () => {
    const m = await conDosRepos();
    m.git.repos = ['johan/prueba', 'johan/queda', 'johan/nuevo'];
    m.git.prs['johan/nuevo'] = [delRepo('johan/nuevo', 1), delRepo('johan/nuevo', 2)];
    await m.sincronizar();
    expect(textos(m.almacen)).toEqual(['Repositorio johan/nuevo en seguimiento']);
    expect(tarjetaDe(m.almacen, urlPr('johan/nuevo', 2)).estado).toBe('pendiente');
  });
});

describe('caso de uso: los errores de GitHub nunca sacan repositorios', () => {
  const casos: [string, (git: GitFalso) => void][] = [
    ['un fallo de red', (git) => { git.falloRepos = new Error('sin red'); }],
    ['una página de la lista que falla (respuesta parcial)', (git) => { git.falloRepos = new Error('GitHub respondió 502 en la página 2'); }],
    ['un token inválido (401)', (git) => { git.falloRepos = new ErrorAccesoGit('invalido', 401, 'GitHub rechaza el token (401).'); }],
    ['un 403 sin acceso a la lista', (git) => { git.falloRepos = new ErrorAccesoGit('sin_acceso', 403, 'El token no tiene acceso (403).'); }],
    ['un 403 por el límite de consultas', (git) => { git.falloRepos = Object.assign(new Error('API rate limit exceeded'), { status: 403 }); }],
    ['el token rechazado mientras se leen los PRs', (git) => { git.repos = ['johan/queda']; git.invalido.add('johan/queda'); }],
  ];

  for (const [nombre, provocar] of casos) {
    it(`${nombre}: nada sale del seguimiento`, async () => {
      const m = await conDosRepos();
      provocar(m.git);
      await m.sincronizar().catch(() => {});
      expect(tarjetaDe(m.almacen, urlPr('johan/prueba', 7)).estado).toBe('pendiente');
      expect(m.almacen.prs.some((p) => p.repo === 'johan/prueba' && p.numero === 7)).toBe(true);
      expect(m.almacen.ajustes[AJUSTE_SEGUIDOS]).toEqual(['johan/prueba', 'johan/queda']);
      expect(textos(m.almacen).join()).not.toContain('fuera de seguimiento');
    });
  }

  it('una lista vacía no saca nada: solo deja un aviso en el registro', async () => {
    const m = await conDosRepos();
    m.git.repos = [];
    const r = await m.sincronizar();
    expect(r.avisos).toEqual(['GitHub devolvió 0 repositorios: no se saca ninguno del seguimiento.']);
    expect(tarjetaDe(m.almacen, urlPr('johan/prueba', 7)).estado).toBe('pendiente');
    expect(m.almacen.ajustes[AJUSTE_SEGUIDOS]).toEqual(['johan/prueba', 'johan/queda']);
  });
});

describe('caso de uso: cambiar el seguimiento es un solo evento por consulta', () => {
  it('varios salen: una sola línea con la lista; las tarjetas se cierran una por una con su motivo', async () => {
    const m = await conDosRepos();
    m.git.repos = ['johan/otra'];
    await m.sincronizar();
    const lineas = m.almacen.actividad.filter((a) => a.texto.includes('fuera de seguimiento'));
    expect(lineas).toEqual([expect.objectContaining({ texto: '2 repositorios fuera de seguimiento', repositorios: ['johan/prueba', 'johan/queda'] })]);
    expect(tarjetaDe(m.almacen, urlPr('johan/prueba', 7)).resultado).toBe('El repositorio johan/prueba ya no está en el seguimiento de la fábrica.');
    expect(tarjetaDe(m.almacen, urlPr('johan/queda', 1)).resultado).toBe('El repositorio johan/queda ya no está en el seguimiento de la fábrica.');
    expect(m.almacen.eventos.filter((e) => e.tipo === 'github.repositorios_fuera')).toHaveLength(1);
  });

  it('varios entran: una sola línea con la lista y su propio evento', async () => {
    const m = await conDosRepos();
    m.git.repos = ['johan/prueba', 'johan/queda', 'johan/a', 'johan/b'];
    await m.sincronizar();
    expect(m.almacen.actividad).toEqual([expect.objectContaining({ texto: '2 repositorios en seguimiento', repositorios: ['johan/a', 'johan/b'] })]);
    expect(m.almacen.eventos.find((e) => e.tipo === 'github.repositorios_en_seguimiento')?.payload).toEqual({ repos: ['johan/a', 'johan/b'] });
  });

  it('en la misma consulta unos salen y otros entran: una línea para cada caso', async () => {
    const m = await conDosRepos();
    m.git.repos = ['johan/queda', 'johan/a'];
    await m.sincronizar();
    expect(textos(m.almacen).sort()).toEqual(['Repositorio johan/a en seguimiento', 'Repositorio johan/prueba fuera de seguimiento']);
  });
});

describe('caso de uso: repositorios de GITHUB_REPOS que el token no ve (una vez por situación)', () => {
  /** Otra instancia sobre la misma base, como después de reiniciar el servidor. */
  const reiniciar = (m: ReturnType<typeof montar>, lista: string[]) => crearSincronizarGithub({
    git: m.git, almacen: m.almacen, reloj: m.deps.reloj, procesar: crearProcesarEventoPr(m.deps), monitor: m.monitor,
    seguimiento: crearSeguimientoRepos(m.deps), lista,
  });
  const avisos = (m: ReturnType<typeof montar>) => m.almacen.actividad.filter((a) => a.texto.startsWith('GITHUB_REPOS'));

  it('la primera vez deja un hito discreto con la lista; la consola avisa en cada consulta', async () => {
    const m = montar(['johan/queda', 'johan/x', 'johan/y']);
    m.git.repos = ['johan/queda'];
    const r = await m.sincronizar();
    expect(r.avisos).toEqual(['GITHUB_REPOS: el token no ve johan/x; no se sigue.', 'GITHUB_REPOS: el token no ve johan/y; no se sigue.']);
    expect(avisos(m)).toEqual([expect.objectContaining({
      areaId: 'devsecops', texto: 'GITHUB_REPOS: el token no ve 2 repositorios; no se siguen', repositorios: ['johan/x', 'johan/y'],
    })]);
    expect(avisos(m)[0].etiqueta).toBeUndefined();
    expect((await m.sincronizar()).avisos).toHaveLength(2);
  });

  it('la misma situación no se repite: ni en la consulta siguiente ni después de reiniciar', async () => {
    const m = montar(['johan/queda', 'johan/x']);
    m.git.repos = ['johan/queda'];
    await m.sincronizar();
    await m.sincronizar();
    await reiniciar(m, ['johan/x', 'Johan/Queda'])();
    expect(avisos(m)).toHaveLength(1);
    expect(avisos(m)[0].texto).toBe('GITHUB_REPOS: el token no ve johan/x; no se sigue');
  });

  it('avisa otra vez si cambia: aparece otro (con la lista completa), o uno se arregla y vuelve a fallar', async () => {
    const m = montar(['johan/queda', 'johan/x']);
    m.git.repos = ['johan/queda'];
    await m.sincronizar();
    await reiniciar(m, ['johan/queda', 'johan/x', 'johan/y'])();
    expect(avisos(m)[0]).toMatchObject({ texto: 'GITHUB_REPOS: el token no ve 2 repositorios; no se siguen', repositorios: ['johan/x', 'johan/y'] });

    m.git.repos = ['johan/queda', 'johan/x', 'johan/y'];
    await reiniciar(m, ['johan/queda', 'johan/x', 'johan/y'])();       // se arreglan: sin hito propio, basta "en seguimiento"
    expect(avisos(m)).toHaveLength(2);
    expect(textos(m.almacen)[0]).toBe('2 repositorios en seguimiento');

    m.git.repos = ['johan/queda', 'johan/y'];
    await reiniciar(m, ['johan/queda', 'johan/x', 'johan/y'])();       // johan/x vuelve a fallar
    expect(avisos(m)).toHaveLength(3);
    expect(avisos(m)[0]).toMatchObject({ texto: 'GITHUB_REPOS: el token no ve johan/x; no se sigue', repositorios: ['johan/x'] });
  });

  it('con una lista vacía de GitHub o el token rechazado no se avisa ni se olvida lo avisado', async () => {
    const m = montar(['johan/queda', 'johan/x']);
    m.git.repos = ['johan/queda'];
    await m.sincronizar();
    m.git.repos = [];
    await m.sincronizar();
    m.git.repos = ['johan/queda'];
    m.git.falloRepos = new ErrorAccesoGit('invalido', 401, 'GitHub rechaza el token (401).');
    await m.sincronizar();
    m.git.falloRepos = null;
    await m.sincronizar();
    expect(avisos(m)).toHaveLength(1);
  });
});

describe('caso de uso: GITHUB_REPOS limita los repositorios que se siguen', () => {
  it('con valores, solo esos que el token ve; los demás repositorios del token no se leen', async () => {
    const m = await conDosRepos(['johan/queda']);
    expect(m.git.pedidos.map((p) => p.repo)).toEqual(['johan/queda']);
    expect(m.almacen.prs.map((p) => p.repo)).toEqual(['johan/queda']);
    expect(m.almacen.ajustes[AJUSTE_SEGUIDOS]).toEqual(['johan/queda']);
  });

  it('los de la lista que el token no ve se avisan en el registro', async () => {
    const m = montar(['johan/queda', 'johan/privado']);
    m.git.repos = ['johan/queda'];
    expect((await m.sincronizar()).avisos).toEqual(['GITHUB_REPOS: el token no ve johan/privado; no se sigue.']);
  });

  it('sacar uno de la lista es el mismo evento "fuera de seguimiento"', async () => {
    const m = await conDosRepos();
    const conLista = crearSincronizarGithub({
      git: m.git, almacen: m.almacen, reloj: m.deps.reloj, procesar: crearProcesarEventoPr(m.deps), monitor: m.monitor,
      seguimiento: m.seguimiento, lista: ['johan/queda'],
    });
    await conLista();
    expect(tarjetaDe(m.almacen, urlPr('johan/prueba', 7))).toMatchObject({ estado: 'cerrada', eleccion: 'fuera_de_seguimiento' });
    expect(textos(m.almacen)).toContain('Repositorio johan/prueba fuera de seguimiento');
  });
});

describe('caso de uso: avisos del webhook según el seguimiento', () => {
  it('antes de la primera lista se admite todo; después, solo los repositorios seguidos', async () => {
    const m = montar();
    expect(m.seguimiento.admite('johan/cualquiera')).toBe(true);
    m.git.repos = ['johan/prueba'];
    await m.sincronizar();
    expect(m.seguimiento.admite('johan/prueba')).toBe(true);
    expect(m.seguimiento.admite('Johan/Prueba')).toBe(true);
    expect(m.seguimiento.admite('johan/otro')).toBe(false);
  });
});
