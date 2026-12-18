import { describe, expect, it } from 'vitest';
import type { AccionDecision, Decision, Peticion, TipoDecision } from '@jt/shared';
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

const peticion = (id: string): Peticion => ({ id, texto: 'Pedido', modo: 'ajuste', archivos: [], carrilId: 'ajuste', areaDestinoId: 'gerencia', estado: 'recibida', fecha: AHORA });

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

  it('rechazar una propuesta la marca y la tarjeta sigue pendiente con las demás', async () => {
    const { almacen, publicador, despachar } = montar([tarjeta()]);
    expect(await despachar('pj', 'item:a:rechazar')).toEqual({ ok: true });
    const d = almacen.decisiones.find((x) => x.id === 'pj')!;
    expect(d.estado).toBe('pendiente');
    expect(d.items!.map((i) => i.estado)).toEqual(['rechazada', 'pendiente']);
    expect(publicador.ultimo('decision.actualizada')!.decision.items![0].estado).toBe('rechazada');
  });

  it('al decidir la última (sin preguntas pendientes) la tarjeta queda resuelta, aunque hubiera archivadas de antes', async () => {
    const { almacen, publicador, despachar } = montar([tarjeta({ items: [item('a', 'archivada'), item('b')] })]);
    expect(await despachar('pj', 'item:b:aprobar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')).toMatchObject({ estado: 'resuelta', resultado: 'Johan resolvió todas las propuestas.' });
    expect(publicador.ultimo('decision.resuelta')).toMatchObject({ id: 'pj', estado: 'resuelta' });
  });

  it('con preguntas pendientes la tarjeta sigue aunque no queden propuestas; "Archivar todas" la cierra', async () => {
    const conPregunta = tarjeta({ items: [item('a', 'archivada'), item('b')], preguntas: [{ indice: 2, autorId: 'luisa', texto: '¿Sí?' }] });
    const { almacen, despachar } = montar([conPregunta]);
    await despachar('pj', 'item:b:rechazar');
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('pendiente');
    expect(await despachar('pj', 'archivar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('archivada');
  });

  it('"Pedir a la oficina" solo se resuelve con una petición real; una propuesta ya resuelta no se vuelve a resolver', async () => {
    const { despachar } = montar([tarjeta({ items: [item('a', 'archivada'), item('b')] })]);
    expect(await despachar('pj', 'item:b:peticion')).toMatchObject({ ok: false, codigo: 'opcion_invalida' });
    expect(await despachar('pj', 'item:b:peticion', 'p-no-existe')).toMatchObject({ ok: false, codigo: 'opcion_invalida' });
    expect(await despachar('pj', 'item:a:aprobar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
  });

  it('Aprobar, Rechazar y Pedir a la oficina, una por una: cada autor lo recuerda; al terminar la tarjeta queda resuelta', async () => {
    const { almacen, despachar } = montar([tarjeta({ items: [item('a'), item('b'), { ...item('c'), autores: ['luisa', 'samuel'] }] })]);
    almacen.guardar({ peticiones: [peticion('p-7')] });
    expect(await despachar('pj', 'item:a:aprobar')).toEqual({ ok: true });
    expect(await despachar('pj', 'item:b:rechazar', 'No es prioridad este mes.')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('pendiente');
    expect(await despachar('pj', 'item:c:peticion', 'p-7')).toEqual({ ok: true });
    const d = almacen.decisiones.find((x) => x.id === 'pj')!;
    expect(d.items!.map((i) => [i.estado, i.motivo, i.peticionId])).toEqual([
      ['aprobada', undefined, undefined], ['rechazada', 'No es prioridad este mes.', undefined], ['peticion', undefined, 'p-7'],
    ]);
    expect(d).toMatchObject({ estado: 'resuelta', resultado: 'Johan resolvió todas las propuestas.' });
    expect(almacen.memorias.map((m) => [m.coordinadorId, m.contenido])).toEqual([
      ['mariana', 'Johan aprobó tu propuesta «Propuesta a».'],
      ['mariana', 'Johan rechazó tu propuesta «Propuesta b». Motivo: No es prioridad este mes.'],
      ['luisa', 'Johan pasó tu propuesta «Propuesta c» a la petición p-7.'],
      ['samuel', 'Johan pasó tu propuesta «Propuesta c» a la petición p-7.'],
    ]);
  });
});

describe('despachador: la propuesta de un personaje (Aprobar, Rechazar o Pedir a la oficina)', () => {
  const TEXTO = 'Permiso de escritura en docs/specs/ en el diseño de los Ajustes.';
  // Guardada con los botones viejos: igual recibe los nuevos.
  const propuesta = () => decision({
    id: 'pp', tipo: 'propuesta', titulo: `Propuesta de Carolina: ${TEXTO}`, prUrl: undefined, areaOrigenId: 'producto',
    opciones: [{ id: 'crear_peticion', texto: 'A petición', accion: 'crear_peticion' }, { id: 'archivar', texto: 'Archivar', accion: 'archivar' }],
    propuesta: { clave: 'propuesta:carolina:x', autorId: 'carolina', texto: TEXTO },
  });

  it('Aprobar la deja resuelta y Carolina lo recuerda', async () => {
    const { almacen, despachar } = montar([propuesta()]);
    expect(await despachar('pp', 'aprobar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pp')).toMatchObject({ estado: 'resuelta', eleccion: 'aprobar', resultado: 'Johan aprobó la propuesta.' });
    expect(almacen.memorias).toMatchObject([{ coordinadorId: 'carolina', tipo: 'decision', contenido: `Johan aprobó tu propuesta «${TEXTO}».` }]);
  });

  it('Rechazar guarda el motivo, si lo hay', async () => {
    const { almacen, despachar } = montar([propuesta()]);
    expect(await despachar('pp', 'rechazar', '  Por ahora no.  ')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pp')).toMatchObject({ estado: 'resuelta', resultado: 'Johan rechazó la propuesta. Motivo: Por ahora no.' });
    expect(almacen.memorias[0].contenido).toBe(`Johan rechazó tu propuesta «${TEXTO}». Motivo: Por ahora no.`);
    const otra = montar([propuesta()]);
    await otra.despachar('pp', 'rechazar');
    expect(otra.almacen.decisiones.find((x) => x.id === 'pp')!.resultado).toBe('Johan rechazó la propuesta.');
  });

  it('Pedir a la oficina la cierra con la petición que se creó', async () => {
    const { almacen, despachar } = montar([propuesta()]);
    expect(await despachar('pp', 'crear_peticion')).toMatchObject({ ok: false, codigo: 'opcion_invalida' });
    almacen.guardar({ peticiones: [peticion('p-3')] });
    expect(await despachar('pp', 'crear_peticion', 'p-3')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pp')).toMatchObject({ estado: 'resuelta', resultado: 'Pasó a la petición p-3.' });
    expect(almacen.memorias[0].contenido).toBe(`Johan pasó tu propuesta «${TEXTO}» a la petición p-3.`);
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

  it('las acciones que todavía no funcionan lo dicen sin inventar una fase y nunca tocan la decisión', async () => {
    const casos: [TipoDecision, AccionDecision, { fase?: number; mensaje: string }][] = [
      // Sin el caso conectado (como en estas pruebas): solo "todavía no está conectada", sin fase.
      ['preguntas_brief', 'seguir_con_supuestos', { mensaje: 'Esta acción todavía no está conectada.' }],
      ['aprobar_spec', 'aprobar_paso', { mensaje: 'Esta acción todavía no está conectada.' }],
      ['revisar_pr', 'cancelar_corrida', { mensaje: 'Esta acción todavía no está conectada.' }],
      // El carril Campaña está en pausa por decisión de Johan: tampoco tiene fase.
      ['aprobar_campana', 'aprobar_paso', { mensaje: 'El carril Campaña está en pausa por decisión de Johan.' }],
      // Los hallazgos sí tienen fase: llegan con Auditoría y Sentry.
      ['hallazgo', 'abrir_correccion', { fase: 13, mensaje: 'Los hallazgos llegan con Auditoría y Sentry en la fase 13.' }],
      ['hallazgo', 'descartar_hallazgo', { fase: 13, mensaje: 'Los hallazgos llegan con Auditoría y Sentry en la fase 13.' }],
    ];
    for (const [tipo, accion, esperado] of casos) {
      const { almacen, despachar } = montar([decision({ id: 'x', tipo, opciones: [{ id: 'o', texto: 'O', accion }] })]);
      const r = await despachar('x', 'o');
      expect(r, `${tipo} · ${accion}`).toEqual({ ok: false, codigo: 'no_disponible', ...esperado });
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
