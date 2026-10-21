import { describe, expect, it } from 'vitest';
import { ALERTAS, AHORA, decision, ids, prGuardado, prRemoto } from '../../../test/datos';
import { procesarEventoGithub, revisarAlertas, type EstadoOficina } from './engine';

const vacio = (): EstadoOficina => ({ prs: [], decisiones: [] });
const ctx = (inicial = false) => ({ ahora: AHORA, alertas: ALERTAS, nuevoId: ids(), inicial });

describe('motor: PR abierto', () => {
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

  it('fusionado: cierra la tarjeta sola y anota el hito', () => {
    const c = procesarEventoGithub(estado(), { tipo: 'pr', pr: prRemoto({ estado: 'fusionado', fusionado: AHORA }) }, ctx());
    expect(c.prs[0]).toMatchObject({ estado: 'fusionado', fusionado: AHORA });
    expect(c.decisiones[0]).toMatchObject({ id: 'd-1', estado: 'resuelta', eleccion: 'fusionado_en_github', resueltaEn: AHORA });
    expect(c.mensajes).toContainEqual({ tipo: 'decision.resuelta', id: 'd-1', eleccion: 'fusionado_en_github', accion: 'aprobar_paso' });
    expect(c.actividad.map((a) => a.texto)).toEqual(['PR #7 fusionado en johan/prueba: «Agregar botón de exportar».']);
  });

  it('cerrado sin fusionar: archiva la tarjeta, sin hito en Actividad', () => {
    const c = procesarEventoGithub(estado(), { tipo: 'pr', pr: prRemoto({ estado: 'cerrado', cerrado: AHORA }) }, ctx());
    expect(c.prs[0]).toMatchObject({ estado: 'cerrado', cerrado: AHORA });
    expect(c.decisiones[0]).toMatchObject({ estado: 'archivada', eleccion: 'cerrado_en_github' });
    expect(c.mensajes).toContainEqual({ tipo: 'decision.resuelta', id: 'd-1', eleccion: 'cerrado_en_github', accion: 'archivar' });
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
    expect(c.mensajes).toEqual([{ tipo: 'pr.actualizado', pr: prGuardado({ ci: 'rojo' }) }]);
    const otro = procesarEventoGithub(estado, { tipo: 'ci', repo: 'johan/prueba', sha: 'zzz', ci: 'rojo' }, ctx());
    expect(otro.prs).toEqual([]);
  });
});

describe('motor: alertas periódicas', () => {
  it('sube a prioridad alta la tarjeta de un PR que pasó los 2 días', () => {
    const estado = { prs: [prGuardado({ abierto: '2026-10-18T09:59' })], decisiones: [decision()] };
    const c = revisarAlertas(estado, ctx());
    expect(c.decisiones).toEqual([decision({ prioridad: 'alta' })]);
    expect(c.mensajes).toEqual([{ tipo: 'decision.actualizada', decision: decision({ prioridad: 'alta' }) }]);
  });

  it('no toca tarjetas a tiempo, resueltas ni de prioridad mayor', () => {
    const estado = {
      prs: [prGuardado({ abierto: '2026-10-15T09:00' })],
      decisiones: [decision({ id: 'd-2', estado: 'archivada' }), decision({ id: 'd-3', prioridad: 'urgente' })],
    };
    expect(revisarAlertas(estado, ctx()).decisiones).toEqual([]);
    expect(revisarAlertas({ prs: [prGuardado()], decisiones: [decision()] }, ctx()).decisiones).toEqual([]);
  });
});
