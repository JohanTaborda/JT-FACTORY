import { describe, expect, it } from 'vitest';
import type { AccionDecision, Decision, TipoDecision } from '@jt/shared';
import { ALERTAS, AHORA, decision, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearDespacharDecision, type DepsDespachar } from './despachar-decision';
import { crearProcesarEventoPr } from './procesar-evento-pr';

function montar(decisiones: Decision[] = [], acciones: DepsDespachar['acciones'] = {}) {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const deps = { almacen, publicador, reloj: new RelojFijo(), alertas: ALERTAS, nuevoId: ids() };
  const procesar = crearProcesarEventoPr(deps);
  procesar({ tipo: 'pr', pr: prRemoto() });
  almacen.guardar({ decisiones });
  publicador.mensajes = [];
  return { almacen, publicador, procesar, despachar: crearDespacharDecision({ ...deps, acciones }) };
}

const alerta = (cambios: Partial<Decision> = {}) => decision({
  id: 'a-1', tipo: 'alerta', titulo: '2 PRs llevan más de 2 días esperando', prUrl: undefined,
  opciones: [{ id: 'atender', texto: 'Ya la atendí', accion: 'atender' }, { id: 'archivar', texto: 'Archivar', accion: 'archivar' }],
  alerta: { clave: 'prs_estancados', condicion: 'a\nb' },
  ...cambios,
});

describe('despachador: "Propuestas de la junta", una por una o todas', () => {
  const item = (id: string, estado: 'pendiente' | 'archivada' = 'pendiente') => ({ id, texto: `Propuesta ${id}`, autores: ['mariana'], matices: [], estado });
  const tarjeta = (cambios: Partial<Decision> = {}) => decision({
    id: 'pj', tipo: 'propuesta', titulo: 'Propuestas de la junta «Delta»', prUrl: undefined, areaOrigenId: 'gerencia',
    items: [item('a'), item('b')], preguntas: [],
    opciones: [
      { id: 'archivar', texto: 'Archivar todas', accion: 'archivar' },
      { id: 'item:a:peticion', texto: 'A petición', accion: 'crear_peticion' }, { id: 'item:a:archivar', texto: 'Archivar', accion: 'archivar' },
      { id: 'item:b:peticion', texto: 'A petición', accion: 'crear_peticion' }, { id: 'item:b:archivar', texto: 'Archivar', accion: 'archivar' },
    ],
    ...cambios,
  });

  it('archivar una propuesta la marca y la tarjeta sigue pendiente con las demás', async () => {
    const { almacen, publicador, despachar } = montar([tarjeta()]);
    expect(await despachar('pj', 'item:a:archivar')).toEqual({ ok: true });
    const d = almacen.decisiones.find((x) => x.id === 'pj')!;
    expect(d.estado).toBe('pendiente');
    expect(d.items!.map((i) => i.estado)).toEqual(['archivada', 'pendiente']);
    expect(publicador.ultimo('decision.actualizada')!.decision.items![0].estado).toBe('archivada');
  });

  it('al archivar la última (sin preguntas pendientes) la tarjeta queda archivada', async () => {
    const { almacen, publicador, despachar } = montar([tarjeta({ items: [item('a', 'archivada'), item('b')] })]);
    expect(await despachar('pj', 'item:b:archivar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')).toMatchObject({ estado: 'archivada', resultado: 'Johan archivó todas las propuestas.' });
    expect(publicador.ultimo('decision.resuelta')).toMatchObject({ id: 'pj', estado: 'archivada' });
  });

  it('con preguntas pendientes la tarjeta sigue aunque no queden propuestas; "Archivar todas" la cierra', async () => {
    const conPregunta = tarjeta({ items: [item('a', 'archivada'), item('b')], preguntas: [{ indice: 2, autorId: 'luisa', texto: '¿Sí?' }] });
    const { almacen, despachar } = montar([conPregunta]);
    await despachar('pj', 'item:b:archivar');
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('pendiente');
    expect(await despachar('pj', 'archivar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('archivada');
  });

  it('"A petición" de una propuesta llega en la fase 11; una propuesta ya archivada no se vuelve a archivar', async () => {
    const { despachar } = montar([tarjeta({ items: [item('a', 'archivada'), item('b')] })]);
    expect(await despachar('pj', 'item:b:peticion')).toMatchObject({ ok: false, codigo: 'no_disponible', fase: 11 });
    expect(await despachar('pj', 'item:a:archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
  });
});

describe('despachador: cada acción de una tarjeta ejecuta su caso de uso', () => {
  it('Archivar un PR: quita la tarjeta, deja de contar en Esperan a Johan y queda en el historial con su resultado', async () => {
    const { almacen, publicador, despachar } = montar();
    expect(await despachar('d-1', 'archivar')).toEqual({ ok: true });
    const resultado = 'Archivada por Johan: vuelve si el PR recibe commits nuevos.';
    expect(almacen.decisiones.find((d) => d.id === 'd-1')).toMatchObject({ estado: 'archivada', eleccion: 'archivar', resueltaEn: AHORA, resultado });
    expect(publicador.tipos()).toEqual(['decision.resuelta', 'metricas.actualizadas']);
    expect(publicador.mensajes[0]).toEqual({
      tipo: 'decision.resuelta', id: 'd-1', estado: 'archivada', eleccion: 'archivar', accion: 'archivar', resultado, resueltaEn: AHORA,
    });
    expect(publicador.ultimo('metricas.actualizadas')!.metricas).toMatchObject({ esperanAJohan: 0, prsPorRevisar: 1 });
    expect(almacen.eventos.at(-1)).toMatchObject({
      tipo: 'decision.resuelta', fecha: AHORA, payload: { id: 'd-1', opcionId: 'archivar', accion: 'archivar', estado: 'archivada', resultado },
    });
  });

  it('la tarjeta archivada vuelve si el PR recibe commits nuevos', async () => {
    const { almacen, despachar, procesar } = montar();
    await despachar('d-1', 'archivar');
    procesar({ tipo: 'pr', pr: prRemoto({ sha: 'nuevo' }) });
    expect(almacen.decisiones.filter((d) => d.estado === 'pendiente')).toHaveLength(1);
  });

  it('Atender una alerta la deja resuelta, con la acción ejecutada', async () => {
    const { almacen, publicador, despachar } = montar([alerta()]);
    expect(await despachar('a-1', 'atender')).toEqual({ ok: true });
    expect(almacen.decisiones.find((d) => d.id === 'a-1')).toMatchObject({
      estado: 'resuelta', eleccion: 'atender', resueltaEn: AHORA, resultado: 'Atendida por Johan.',
    });
    expect(publicador.mensajes[0]).toMatchObject({ tipo: 'decision.resuelta', id: 'a-1', estado: 'resuelta', accion: 'atender' });
  });

  it('Archivar una alerta: vuelve solo si cambia su condición', async () => {
    const { almacen, despachar } = montar([alerta()]);
    await despachar('a-1', 'archivar');
    expect(almacen.decisiones.find((d) => d.id === 'a-1')).toMatchObject({
      estado: 'archivada', resultado: 'Archivada por Johan: vuelve solo si cambia su condición.',
    });
  });

  it('Fusionar sin los carriles conectados todavía no está disponible', async () => {
    const { almacen, publicador, despachar } = montar();
    expect(await despachar('d-1', 'fusionar')).toMatchObject({ ok: false, codigo: 'no_disponible' });
    expect(almacen.decisiones.find((d) => d.id === 'd-1')!.estado).toBe('pendiente');
    expect(publicador.mensajes).toEqual([]);
  });

  it('si el caso falla (GitHub no dejó fusionar), la tarjeta sigue pendiente y se dice por qué', async () => {
    const { almacen, despachar } = montar([], { aprobar_paso: async () => { throw new Error('GitHub no dejó fusionar el PR #8.'); } });
    expect(await despachar('d-1', 'fusionar')).toEqual({ ok: false, codigo: 'fallo', mensaje: 'GitHub no dejó fusionar el PR #8.' });
    expect(almacen.decisiones.find((d) => d.id === 'd-1')!.estado).toBe('pendiente');
  });

  it('con los carriles conectados, Fusionar resuelve la tarjeta con lo que diga el caso', async () => {
    const { almacen, despachar } = montar([], { aprobar_paso: async () => ({ estado: 'resuelta', resultado: 'PR #8 fusionado desde la bandeja.' }) });
    expect(await despachar('d-1', 'fusionar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((d) => d.id === 'd-1')).toMatchObject({ estado: 'resuelta', resultado: 'PR #8 fusionado desde la bandeja.' });
  });

  it('las acciones de fases futuras responden con su fase y nunca tocan la decisión', async () => {
    const casos: [TipoDecision, AccionDecision, number][] = [
      // Sin los carriles conectados (por ejemplo, en estas pruebas), Seguir con supuestos espera su fase.
      ['preguntas_brief', 'seguir_con_supuestos', 11],
      ['aprobar_spec', 'aprobar_paso', 11], ['aprobar_spec', 'pedir_cambios', 11],
      ['revisar_pr', 'pedir_cambios', 11], ['revisar_pr', 'cancelar_corrida', 11],
      ['reintentos_agotados', 'cancelar_corrida', 11], ['propuesta', 'crear_peticion', 11],
      ['hallazgo', 'abrir_correccion', 13], ['hallazgo', 'descartar_hallazgo', 13],
    ];
    for (const [tipo, accion, fase] of casos) {
      const { almacen, despachar } = montar([decision({ id: 'x', tipo, opciones: [{ id: 'o', texto: 'O', accion }] })]);
      expect(await despachar('x', 'o'), `${tipo} · ${accion}`).toMatchObject({ ok: false, codigo: 'no_disponible', fase });
      expect(almacen.decisiones.find((d) => d.id === 'x')!.estado).toBe('pendiente');
    }
  });

  it('Responder las preguntas de Juan no se despacha desde la tarjeta: se hace en el brief de la petición', async () => {
    const { almacen, despachar } = montar([decision({ id: 'x', tipo: 'preguntas_brief', opciones: [{ id: 'responder', texto: 'Responder', accion: 'responder_brief' }] })]);
    expect(await despachar('x', 'responder')).toMatchObject({ ok: false, codigo: 'opcion_invalida', mensaje: 'Responde desde el brief de la petición.' });
    expect(almacen.decisiones.find((d) => d.id === 'x')!.estado).toBe('pendiente');
  });

  it('rechaza decisiones que no existen, ya resueltas, cerradas u opciones inválidas', async () => {
    const { despachar } = montar([decision({ id: 'cerrada', estado: 'cerrada' })]);
    expect(await despachar('nada', 'archivar')).toMatchObject({ ok: false, codigo: 'no_existe' });
    expect(await despachar('d-1', 'inventada')).toMatchObject({ ok: false, codigo: 'opcion_invalida' });
    expect(await despachar('cerrada', 'archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
    await despachar('d-1', 'archivar');
    expect(await despachar('d-1', 'archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
  });
});
