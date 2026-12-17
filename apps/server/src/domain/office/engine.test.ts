import { describe, expect, it } from 'vitest';
import { ALERTAS, AHORA, decision, ids, prGuardado, prRemoto } from '../../../test/datos';
import type { Decision } from '@jt/shared';
import { procesarEventoGithub, revisarAlertas, type EstadoOficina } from './engine';
import { ELECCION_FUERA_DE_SEGUIMIENTO, motivoFueraDeSeguimiento } from './seguimiento';

const vacio = (): EstadoOficina => ({ prs: [], decisiones: [] });
const ctx = (inicial = false) => ({ ahora: AHORA, alertas: ALERTAS, nuevoId: ids(), inicial });

describe('motor: PR abierto', () => {
  it('el PR de una corrida se reconoce por su rama: el PR y su tarjeta llevan la corrida', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto({ rama: 'feature/corrida-7-envio-gratis' }) }, ctx());
    expect(c.prs[0]!.corridaId).toBe('c-7');
    expect(c.decisiones[0]).toMatchObject({ tipo: 'revisar_pr', corridaId: 'c-7' });
    const otro = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto({ rama: 'feature/otra-cosa' }) }, ctx());
    expect(otro.prs[0]!.corridaId).toBeUndefined();
    expect(otro.decisiones[0]!.corridaId).toBeUndefined();
  });

  it('guarda el PR y crea la decisión "revisar_pr" con su enlace', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto() }, ctx());
    expect(c.prs).toEqual([prGuardado()]);
    expect(c.decisiones).toHaveLength(1);
    const d = c.decisiones[0];
    expect(d).toMatchObject({
      id: 'd-1', tipo: 'revisar_pr', estado: 'pendiente', prUrl: prRemoto().url, areaOrigenId: 'devsecops',
      titulo: 'PR #7: Agregar botón de exportar', creada: AHORA, prioridad: 'media',
    });
    expect(d.opciones.map((o) => o.accion)).toEqual(['aprobar_paso', 'archivar']);
  });

  it('avisa por WebSocket: PR, decisión nueva y el hito en Actividad', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto() }, ctx());
    expect(c.mensajes.map((m) => m.tipo)).toEqual(['pr.actualizado', 'decision.nueva', 'notificacion']);
    expect(c.mensajes[2]).toMatchObject({ texto: 'PR #7 abierto en johan/prueba: «Agregar botón de exportar».', areaId: 'devsecops' });
    expect(c.actividad.map((a) => a.texto)).toEqual([
      'PR #7 abierto en johan/prueba: «Agregar botón de exportar».',
      'Llegó a la bandeja: PR #7: Agregar botón de exportar',
    ]);
  });

  it('en la primera sincronización crea la decisión pero no llena Actividad', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto() }, ctx(true));
    expect(c.decisiones).toHaveLength(1);
    expect(c.actividad).toEqual([]);
    expect(c.mensajes.map((m) => m.tipo)).toEqual(['pr.actualizado', 'decision.nueva']);
  });

  it('un borrador no crea decisión', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto({ borrador: true }) }, ctx());
    expect(c.prs).toHaveLength(1);
    expect(c.decisiones).toEqual([]);
  });

  it('el mismo PR sin cambios no produce nada (la consulta cada 5 minutos es idempotente)', () => {
    const estado = { prs: [prGuardado()], decisiones: [decision()] };
    const c = procesarEventoGithub(estado, { tipo: 'pr', pr: prRemoto() }, ctx());
    expect(c).toEqual({ prs: [], decisiones: [], mensajes: [], actividad: [] });
  });

  it('un PR que lleva más de 2 días abierto llega con prioridad alta', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto({ abierto: '2026-10-17T09:00' }) }, ctx());
    expect(c.decisiones[0].prioridad).toBe('alta');
  });
});

describe('motor: PR fusionado o cerrado', () => {
  const estado = () => ({ prs: [prGuardado()], decisiones: [decision()] });

  it('fusionado: la tarjeta queda cerrada (no la resolvió Johan en la bandeja), con el motivo, y anota el hito', () => {
    const c = procesarEventoGithub(estado(), { tipo: 'pr', pr: prRemoto({ estado: 'fusionado', fusionado: AHORA }) }, ctx());
    expect(c.prs[0]).toMatchObject({ estado: 'fusionado', fusionado: AHORA });
    expect(c.decisiones[0]).toMatchObject({ id: 'd-1', estado: 'cerrada', eleccion: 'fusionado_en_github', resueltaEn: AHORA, resultado: 'Fusionado en GitHub.' });
    expect(c.mensajes).toContainEqual({
      tipo: 'decision.resuelta', id: 'd-1', estado: 'cerrada', eleccion: 'fusionado_en_github', resultado: 'Fusionado en GitHub.', resueltaEn: AHORA,
    });
    expect(c.actividad.map((a) => a.texto)).toEqual(['PR #7 fusionado en johan/prueba: «Agregar botón de exportar».']);
  });

  it('cerrado sin fusionar: la tarjeta queda cerrada con su motivo, sin hito en Actividad', () => {
    const c = procesarEventoGithub(estado(), { tipo: 'pr', pr: prRemoto({ estado: 'cerrado', cerrado: AHORA }) }, ctx());
    expect(c.prs[0]).toMatchObject({ estado: 'cerrado', cerrado: AHORA });
    expect(c.decisiones[0]).toMatchObject({ estado: 'cerrada', eleccion: 'cerrado_en_github', resultado: 'Cerrado en GitHub sin fusionar.' });
    expect(c.mensajes).toContainEqual({
      tipo: 'decision.resuelta', id: 'd-1', estado: 'cerrada', eleccion: 'cerrado_en_github', resultado: 'Cerrado en GitHub sin fusionar.', resueltaEn: AHORA,
    });
    expect(c.actividad).toEqual([]);
  });

  it('un PR fusionado que no conocía (consulta de la semana) se guarda sin crear decisión', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto({ estado: 'fusionado', fusionado: '2026-10-19T15:00' }) }, ctx(true));
    expect(c.prs).toHaveLength(1);
    expect(c.decisiones).toEqual([]);
    expect(c.actividad).toEqual([]);
  });
});

describe('motor: tarjeta archivada', () => {
  const archivada = () => ({ prs: [prGuardado()], decisiones: [decision({ estado: 'archivada', eleccion: 'archivar', resueltaEn: AHORA })] });

  it('no vuelve si el PR no cambia de commit', () => {
    const c = procesarEventoGithub(archivada(), { tipo: 'pr', pr: prRemoto({ titulo: 'Otro título' }) }, ctx());
    expect(c.decisiones).toEqual([]);
  });

  it('vuelve como tarjeta nueva si el PR recibe commits nuevos', () => {
    const c = procesarEventoGithub(archivada(), { tipo: 'pr', pr: prRemoto({ sha: 'bbb222' }) }, ctx());
    expect(c.decisiones).toHaveLength(1);
    expect(c.decisiones[0]).toMatchObject({ id: 'd-1', estado: 'pendiente', creada: AHORA });
    expect(c.mensajes.map((m) => m.tipo)).toContain('decision.nueva');
  });
});

describe('motor: repositorio que vuelve al seguimiento', () => {
  // La tarjeta se cerró cuando el repositorio salió y su PR abierto se retiró de la base.
  const cerrada = () => ({
    prs: [],
    decisiones: [decision({ id: 'd-vieja', estado: 'cerrada', eleccion: ELECCION_FUERA_DE_SEGUIMIENTO, resueltaEn: AHORA, resultado: motivoFueraDeSeguimiento('johan/prueba') })],
  });

  it('su PR abierto vuelve a tener tarjeta, como uno nuevo, aunque no haya cambiado de commit', () => {
    const c = procesarEventoGithub(cerrada(), { tipo: 'pr', pr: prRemoto() }, ctx(true));
    expect(c.prs).toHaveLength(1);
    expect(c.decisiones).toHaveLength(1);
    expect(c.decisiones[0]).toMatchObject({ estado: 'pendiente', prUrl: 'https://github.com/johan/prueba/pull/7' });
    expect(c.decisiones[0].id).not.toBe('d-vieja');
  });

  it('cargado como la primera sincronización: sin hitos viejos en Actividad', () => {
    expect(procesarEventoGithub(cerrada(), { tipo: 'pr', pr: prRemoto() }, ctx(true)).actividad).toEqual([]);
  });
});

describe('motor: CI', () => {
  it('sin dato de CI (webhook) conserva el del mismo commit y pasa a "pendiente" con uno nuevo', () => {
    const estado = { prs: [prGuardado({ ci: 'verde' })], decisiones: [decision()] };
    const igual = procesarEventoGithub(estado, { tipo: 'pr', pr: prRemoto({ ci: undefined, titulo: 'Nuevo' }) }, ctx());
    expect(igual.prs[0].ci).toBe('verde');
    const nuevo = procesarEventoGithub(estado, { tipo: 'pr', pr: prRemoto({ ci: undefined, sha: 'ccc333' }) }, ctx());
    expect(nuevo.prs[0].ci).toBe('pendiente');
  });

  it('un PR cerrado o fusionado sin dato de CI queda "sin CI", no "pendiente"', () => {
    const c = procesarEventoGithub(vacio(), { tipo: 'pr', pr: prRemoto({ ci: undefined, estado: 'fusionado', fusionado: AHORA }) }, ctx());
    expect(c.prs[0].ci).toBe('sin_ci');
  });

  it('un resultado de Actions actualiza el PR abierto de ese commit', () => {
    const estado = { prs: [prGuardado({ ci: 'pendiente' })], decisiones: [decision()] };
    const c = procesarEventoGithub(estado, { tipo: 'ci', repo: 'johan/prueba', sha: 'aaa111', ci: 'rojo' }, ctx());
    expect(c.prs).toEqual([prGuardado({ ci: 'rojo' })]);
    expect(c.mensajes[0]).toEqual({ tipo: 'pr.actualizado', pr: prGuardado({ ci: 'rojo' }) });
    const otro = procesarEventoGithub(estado, { tipo: 'ci', repo: 'johan/prueba', sha: 'zzz', ci: 'rojo' }, ctx());
    expect(otro.prs).toEqual([]);
  });
});

describe('motor: alertas periódicas', () => {
  it('sube a prioridad alta la tarjeta de un PR que pasó los 2 días', () => {
    const estado = { prs: [prGuardado({ abierto: '2026-10-18T09:59' })], decisiones: [decision()] };
    const c = revisarAlertas(estado, ctx());
    expect(c.decisiones.filter((d) => d.tipo === 'revisar_pr')).toEqual([decision({ prioridad: 'alta' })]);
    expect(c.mensajes).toContainEqual({ tipo: 'decision.actualizada', decision: decision({ prioridad: 'alta' }) });
  });

  it('no toca tarjetas a tiempo, resueltas ni de prioridad mayor', () => {
    const estado = {
      prs: [prGuardado({ abierto: '2026-10-15T09:00' })],
      decisiones: [decision({ id: 'd-2', estado: 'archivada' }), decision({ id: 'd-3', prioridad: 'urgente' })],
    };
    expect(revisarAlertas(estado, ctx()).decisiones.filter((d) => d.tipo === 'revisar_pr')).toEqual([]);
    expect(revisarAlertas({ prs: [prGuardado()], decisiones: [decision()] }, ctx()).decisiones).toEqual([]);
  });
});

describe('motor: CI en rojo', () => {
  it('un PR abierto cuyo CI pasa a rojo deja un hito IMPORTANTE en Actividad y un aviso', () => {
    const estado = { prs: [prGuardado({ ci: 'pendiente' })], decisiones: [decision()] };
    const c = procesarEventoGithub(estado, { tipo: 'ci', repo: 'johan/prueba', sha: 'aaa111', ci: 'rojo' }, ctx());
    expect(c.actividad).toEqual([{ fecha: AHORA, areaId: 'devsecops', etiqueta: 'IMPORTANTE', texto: 'CI en rojo en el PR #7 de johan/prueba: «Agregar botón de exportar».' }]);
    expect(c.mensajes).toContainEqual({ tipo: 'notificacion', areaId: 'devsecops', etiqueta: 'IMPORTANTE', texto: 'CI en rojo en el PR #7 de johan/prueba: «Agregar botón de exportar».' });
  });

  it('también cuando la consulta periódica trae el PR con el CI en rojo', () => {
    const estado = { prs: [prGuardado({ ci: 'verde' })], decisiones: [decision()] };
    const c = procesarEventoGithub(estado, { tipo: 'pr', pr: prRemoto({ ci: 'rojo', sha: 'bbb222' }) }, ctx());
    expect(c.actividad.map((a) => a.texto)).toContain('CI en rojo en el PR #7 de johan/prueba: «Agregar botón de exportar».');
  });

  it('no repite el hito si sigue en rojo, ni lo anota en la primera sincronización ni para PRs cerrados', () => {
    const rojo = { prs: [prGuardado({ ci: 'rojo' })], decisiones: [decision()] };
    expect(procesarEventoGithub(rojo, { tipo: 'pr', pr: prRemoto({ ci: 'rojo', titulo: 'Otro' }) }, ctx()).actividad).toEqual([]);
    expect(procesarEventoGithub({ prs: [], decisiones: [] }, { tipo: 'pr', pr: prRemoto({ ci: 'rojo' }) }, ctx(true)).actividad).toEqual([]);
    const cerrado = procesarEventoGithub({ prs: [], decisiones: [] }, { tipo: 'pr', pr: prRemoto({ ci: 'rojo', estado: 'cerrado', cerrado: AHORA }) }, ctx());
    expect(cerrado.actividad).toEqual([]);
  });
});

describe('motor: alerta de PRs estancados', () => {
  const viejo = (numero: number, abierto = '2026-10-15T10:00') =>
    prGuardado({ numero, abierto, url: `https://github.com/johan/prueba/pull/${numero}`, titulo: `PR ${numero}` });
  const alertas = (ds: Decision[]) => ds.filter((d) => d.tipo === 'alerta');

  it('llega UNA alerta con los PRs que pasan el umbral, con su hito de decisión nueva', () => {
    const c = revisarAlertas({ prs: [viejo(1), viejo(2), viejo(3, '2026-10-20T09:00')], decisiones: [] }, ctx());
    expect(alertas(c.decisiones)).toHaveLength(1);
    const d = alertas(c.decisiones)[0];
    expect(d).toMatchObject({
      tipo: 'alerta', estado: 'pendiente', prioridad: 'alta', creada: AHORA, titulo: '2 PRs llevan más de 2 días esperando',
      alerta: { clave: 'prs_estancados', condicion: 'https://github.com/johan/prueba/pull/1\nhttps://github.com/johan/prueba/pull/2' },
    });
    expect(d.enlaces!.map((e) => e.url)).toEqual(['https://github.com/johan/prueba/pull/1', 'https://github.com/johan/prueba/pull/2']);
    expect(d.opciones.map((o) => o.accion)).toEqual(['atender', 'archivar']);
    expect(c.mensajes).toContainEqual({ tipo: 'decision.nueva', decision: d });
    expect(c.actividad).toContainEqual({ fecha: AHORA, areaId: 'devsecops', etiqueta: 'DECISIÓN', texto: 'Llegó a la bandeja: 2 PRs llevan más de 2 días esperando' });
  });

  it('no la repite mientras está pendiente; si cambia la lista, actualiza la misma tarjeta', () => {
    const primera = alertas(revisarAlertas({ prs: [viejo(1)], decisiones: [] }, ctx()).decisiones)[0];
    expect(revisarAlertas({ prs: [viejo(1)], decisiones: [primera] }, ctx()).decisiones).toEqual([]);
    const c = revisarAlertas({ prs: [viejo(1), viejo(2)], decisiones: [primera] }, ctx());
    expect(c.decisiones).toHaveLength(1);
    expect(c.decisiones[0]).toMatchObject({ id: primera.id, estado: 'pendiente', titulo: '2 PRs llevan más de 2 días esperando' });
    expect(c.mensajes).toEqual([{ tipo: 'decision.actualizada', decision: c.decisiones[0] }]);
  });

  it('archivada o atendida no vuelve con los mismos PRs (ni con menos); vuelve si un PR nuevo pasa el umbral', () => {
    const d = alertas(revisarAlertas({ prs: [viejo(1), viejo(2)], decisiones: [] }, ctx()).decisiones)[0];
    for (const estado of ['archivada', 'resuelta'] as const) {
      const cerrada = { ...d, estado, resueltaEn: AHORA };
      expect(revisarAlertas({ prs: [viejo(1), viejo(2)], decisiones: [cerrada] }, ctx()).decisiones).toEqual([]);
      expect(revisarAlertas({ prs: [viejo(1)], decisiones: [cerrada] }, ctx()).decisiones).toEqual([]);
      const vuelve = alertas(revisarAlertas({ prs: [viejo(1), viejo(2), viejo(3)], decisiones: [cerrada] }, { ...ctx(), nuevoId: ids('n') }).decisiones);
      expect(vuelve).toHaveLength(1);
      expect(vuelve[0].id).not.toBe(d.id);
      expect(vuelve[0].estado).toBe('pendiente');
    }
  });

  it('si los PRs se fusionan o cierran en GitHub, la alerta pendiente queda cerrada con su motivo', () => {
    const d = alertas(revisarAlertas({ prs: [viejo(1)], decisiones: [] }, ctx()).decisiones)[0];
    const c = revisarAlertas({ prs: [{ ...viejo(1), estado: 'fusionado', fusionado: AHORA }], decisiones: [d] }, ctx());
    const motivo = 'Ya no hay PRs estancados: se fusionaron, se cerraron, pasaron a borrador o su repositorio salió del seguimiento.';
    expect(c.decisiones).toEqual([{ ...d, estado: 'cerrada', resueltaEn: AHORA, resultado: motivo }]);
    expect(c.mensajes).toEqual([{ tipo: 'decision.resuelta', id: d.id, estado: 'cerrada', resultado: motivo, resueltaEn: AHORA }]);
  });

  it('si el repositorio de los PRs estancados sale del seguimiento (ya no están), la alerta se cierra con el mismo motivo', () => {
    const d = alertas(revisarAlertas({ prs: [viejo(1)], decisiones: [] }, ctx()).decisiones)[0];
    const c = revisarAlertas({ prs: [], decisiones: [d] }, ctx());
    expect(c.decisiones[0]).toMatchObject({ id: d.id, estado: 'cerrada', resultado: expect.stringContaining('su repositorio salió del seguimiento') });
  });

  it('después de cerrada, si otro PR pasa el umbral llega una alerta nueva', () => {
    const d = { ...alertas(revisarAlertas({ prs: [viejo(1)], decisiones: [] }, ctx()).decisiones)[0], estado: 'cerrada' as const };
    expect(alertas(revisarAlertas({ prs: [viejo(2)], decisiones: [d] }, ctx()).decisiones)).toHaveLength(1);
  });
});

describe('motor: alertas del token de GitHub', () => {
  const acceso = (estado: 'ok' | 'invalido' | 'sin_acceso', cambios = {}) => ({ estado, huella: 'h1', ...cambios });
  const revisar = (decisiones: Decision[], github: Parameters<typeof revisarAlertas>[2]) => revisarAlertas({ prs: [], decisiones }, ctx(), github);

  it('token inválido: alerta urgente inmediata; no vuelve si se archiva y el token sigue igual; vuelve con otro token', () => {
    const c = revisar([], acceso('invalido'));
    expect(c.decisiones).toHaveLength(1);
    const d = c.decisiones[0];
    expect(d).toMatchObject({ tipo: 'alerta', prioridad: 'urgente', alerta: { clave: 'token_github_acceso', condicion: 'invalido:h1' } });
    const archivada = { ...d, estado: 'archivada' as const };
    expect(revisar([archivada], acceso('invalido')).decisiones).toEqual([]);
    expect(revisar([archivada], acceso('invalido', { huella: 'h2' })).decisiones).toHaveLength(1);
  });

  it('cuando el token vuelve a funcionar, la alerta pendiente queda cerrada', () => {
    const d = revisar([], acceso('invalido')).decisiones[0];
    const c = revisar([d], acceso('ok'));
    expect(c.decisiones[0]).toMatchObject({ id: d.id, estado: 'cerrada', resultado: 'El token de GitHub volvió a funcionar.' });
  });

  it('sin dato del token (sin GITHUB_TOKEN o antes de la primera consulta) no crea ni cierra alertas de token', () => {
    const d = revisar([], acceso('invalido')).decisiones[0];
    expect(revisar([d], null).decisiones).toEqual([]);
    expect(revisar([], undefined).decisiones).toEqual([]);
  });

  it('por vencer: aviso con menos de 30 días; se cierra si el token se renueva', () => {
    const c = revisar([], acceso('ok', { vence: '2026-11-05T10:00' }));
    expect(c.decisiones).toHaveLength(1);
    const d = c.decisiones[0];
    expect(d).toMatchObject({ titulo: 'El token de GitHub vence en 16 días', alerta: { clave: 'token_github_vence' } });
    expect(revisar([d], acceso('ok', { vence: '2026-11-05T10:00' })).decisiones).toEqual([]);
    const renovado = revisar([d], acceso('ok', { huella: 'h2', vence: '2027-10-20T10:00' }));
    expect(renovado.decisiones[0]).toMatchObject({ id: d.id, estado: 'cerrada', resultado: 'El token de GitHub se renovó: ya no vence pronto.' });
  });
});

describe('motor: alertas de Claude y del uso del plan', () => {
  const revisar = (decisiones: Decision[], otras: Parameters<typeof revisarAlertas>[3]) =>
    revisarAlertas({ prs: [], decisiones }, { ...ctx(), nuevoId: ids('c') }, null, otras);

  it('token de Claude inválido: alerta urgente; se cierra cuando vuelve a funcionar', () => {
    const d = revisar([], { claude: { estado: 'invalido', huella: 'c1' } }).decisiones[0];
    expect(d).toMatchObject({ tipo: 'alerta', prioridad: 'urgente', alerta: { clave: 'token_claude_acceso' } });
    expect(revisar([{ ...d, estado: 'archivada' }], { claude: { estado: 'invalido', huella: 'c1' } }).decisiones).toEqual([]);
    expect(revisar([d], { claude: { estado: 'ok', huella: 'c2' } }).decisiones[0]).toMatchObject({
      id: d.id, estado: 'cerrada', resultado: 'El token de Claude volvió a funcionar.',
    });
  });

  it('token de Claude por vencer: aviso 30 días antes (CLAUDE_TOKEN_FECHA + 1 año)', () => {
    const c = revisar([], { claude: { estado: 'ok', huella: 'c1', vence: '2026-11-05T00:00' } });
    expect(c.decisiones[0]).toMatchObject({ alerta: { clave: 'token_claude_vence' }, titulo: 'El token del plan de Claude vence en 15 días' });
    expect(revisar([], { claude: { estado: 'ok', huella: 'c1', vence: '2027-10-20T00:00' } }).decisiones).toEqual([]);
  });

  it('uso del plan: aviso al pasar del 80 %; al 100 %, la pausa de carriles (aunque el aviso se haya archivado)', () => {
    const semana = '2026-10-19T00:00';
    expect(revisar([], { usoPlan: { porcentaje: 80, semana } }).decisiones).toEqual([]);
    const aviso = revisar([], { usoPlan: { porcentaje: 85, semana } }).decisiones[0];
    expect(aviso).toMatchObject({ alerta: { clave: 'uso_plan', condicion: `${semana}:aviso` }, prioridad: 'alta' });
    const archivado = { ...aviso, estado: 'archivada' as const };
    expect(revisar([archivado], { usoPlan: { porcentaje: 90, semana } }).decisiones).toEqual([]);
    const pausa = revisar([archivado], { usoPlan: { porcentaje: 100, semana } }).decisiones[0];
    expect(pausa).toMatchObject({ prioridad: 'urgente', alerta: { condicion: `${semana}:pausa` } });
    expect(pausa.titulo).toContain('carriles en pausa');
  });

  it('sin dato de Claude o del uso no toca sus alertas', () => {
    const d = revisar([], { claude: { estado: 'invalido', huella: 'c1' } }).decisiones[0];
    expect(revisar([d], {}).decisiones).toEqual([]);
    expect(revisar([d], undefined).decisiones).toEqual([]);
  });
});
