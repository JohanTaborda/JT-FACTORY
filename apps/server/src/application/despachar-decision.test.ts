import { describe, expect, it } from 'vitest';
import type { AccionDecision, Decision, TipoDecision } from '@jt/shared';
import { ALERTAS, AHORA, decision, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearDespacharDecision } from './despachar-decision';
import { crearProcesarEventoPr } from './procesar-evento-pr';

function montar(decisiones: Decision[] = []) {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const deps = { almacen, publicador, reloj: new RelojFijo(), alertas: ALERTAS, nuevoId: ids() };
  const procesar = crearProcesarEventoPr(deps);
  procesar({ tipo: 'pr', pr: prRemoto() });
  almacen.guardar({ decisiones });
  publicador.mensajes = [];
  return { almacen, publicador, procesar, despachar: crearDespacharDecision(deps) };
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

  it('archivar una propuesta la marca y la tarjeta sigue pendiente con las demás', () => {
    const { almacen, publicador, despachar } = montar([tarjeta()]);
    expect(despachar('pj', 'item:a:archivar')).toEqual({ ok: true });
    const d = almacen.decisiones.find((x) => x.id === 'pj')!;
    expect(d.estado).toBe('pendiente');
    expect(d.items!.map((i) => i.estado)).toEqual(['archivada', 'pendiente']);
    expect(publicador.ultimo('decision.actualizada')!.decision.items![0].estado).toBe('archivada');
  });

  it('al archivar la última (sin preguntas pendientes) la tarjeta queda archivada', () => {
    const { almacen, publicador, despachar } = montar([tarjeta({ items: [item('a', 'archivada'), item('b')] })]);
    expect(despachar('pj', 'item:b:archivar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')).toMatchObject({ estado: 'archivada', resultado: 'Johan archivó todas las propuestas.' });
    expect(publicador.ultimo('decision.resuelta')).toMatchObject({ id: 'pj', estado: 'archivada' });
  });

  it('con preguntas pendientes la tarjeta sigue aunque no queden propuestas; "Archivar todas" la cierra', () => {
    const conPregunta = tarjeta({ items: [item('a', 'archivada'), item('b')], preguntas: [{ indice: 2, autorId: 'luisa', texto: '¿Sí?' }] });
    const { almacen, despachar } = montar([conPregunta]);
    despachar('pj', 'item:b:archivar');
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('pendiente');
    expect(despachar('pj', 'archivar')).toEqual({ ok: true });
    expect(almacen.decisiones.find((x) => x.id === 'pj')!.estado).toBe('archivada');
  });

  it('"A petición" de una propuesta llega en la fase 11; una propuesta ya archivada no se vuelve a archivar', () => {
    const { despachar } = montar([tarjeta({ items: [item('a', 'archivada'), item('b')] })]);
    expect(despachar('pj', 'item:b:peticion')).toMatchObject({ ok: false, codigo: 'no_disponible', fase: 11 });
    expect(despachar('pj', 'item:a:archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
  });
});

describe('despachador: cada acción de una tarjeta ejecuta su caso de uso', () => {
  it('Archivar un PR: quita la tarjeta, deja de contar en Esperan a Johan y queda en el historial con su resultado', () => {
    const { almacen, publicador, despachar } = montar();
    expect(despachar('d-1', 'archivar')).toEqual({ ok: true });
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

  it('la tarjeta archivada vuelve si el PR recibe commits nuevos', () => {
    const { almacen, despachar, procesar } = montar();
    despachar('d-1', 'archivar');
    procesar({ tipo: 'pr', pr: prRemoto({ sha: 'nuevo' }) });
    expect(almacen.decisiones.filter((d) => d.estado === 'pendiente')).toHaveLength(1);
  });

  it('Atender una alerta la deja resuelta, con la acción ejecutada', () => {
    const { almacen, publicador, despachar } = montar([alerta()]);
    expect(despachar('a-1', 'atender')).toEqual({ ok: true });
    expect(almacen.decisiones.find((d) => d.id === 'a-1')).toMatchObject({
      estado: 'resuelta', eleccion: 'atender', resueltaEn: AHORA, resultado: 'Atendida por Johan.',
    });
    expect(publicador.mensajes[0]).toMatchObject({ tipo: 'decision.resuelta', id: 'a-1', estado: 'resuelta', accion: 'atender' });
  });

  it('Archivar una alerta: vuelve solo si cambia su condición', () => {
    const { almacen, despachar } = montar([alerta()]);
    despachar('a-1', 'archivar');
    expect(almacen.decisiones.find((d) => d.id === 'a-1')).toMatchObject({
      estado: 'archivada', resultado: 'Archivada por Johan: vuelve solo si cambia su condición.',
    });
  });

  it('Fusionar no está disponible hasta la fase 11: el token es de solo lectura y se fusiona en GitHub', () => {
    const { almacen, publicador, despachar } = montar();
    expect(despachar('d-1', 'fusionar')).toEqual({
      ok: false, codigo: 'no_disponible', fase: 11, mensaje: 'Fusiónalo en GitHub: el token de esta fase es de solo lectura.',
    });
    expect(almacen.decisiones.find((d) => d.id === 'd-1')!.estado).toBe('pendiente');
    expect(publicador.mensajes).toEqual([]);
  });

  it('las acciones de fases futuras responden con su fase y nunca tocan la decisión', () => {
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
      expect(despachar('x', 'o'), `${tipo} · ${accion}`).toMatchObject({ ok: false, codigo: 'no_disponible', fase });
      expect(almacen.decisiones.find((d) => d.id === 'x')!.estado).toBe('pendiente');
    }
  });

  it('Responder las preguntas de Juan no se despacha desde la tarjeta: se hace en el brief de la petición', () => {
    const { almacen, despachar } = montar([decision({ id: 'x', tipo: 'preguntas_brief', opciones: [{ id: 'responder', texto: 'Responder', accion: 'responder_brief' }] })]);
    expect(despachar('x', 'responder')).toMatchObject({ ok: false, codigo: 'opcion_invalida', mensaje: 'Responde desde el brief de la petición.' });
    expect(almacen.decisiones.find((d) => d.id === 'x')!.estado).toBe('pendiente');
  });

  it('rechaza decisiones que no existen, ya resueltas, cerradas u opciones inválidas', () => {
    const { despachar } = montar([decision({ id: 'cerrada', estado: 'cerrada' })]);
    expect(despachar('nada', 'archivar')).toMatchObject({ ok: false, codigo: 'no_existe' });
    expect(despachar('d-1', 'inventada')).toMatchObject({ ok: false, codigo: 'opcion_invalida' });
    expect(despachar('cerrada', 'archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
    despachar('d-1', 'archivar');
    expect(despachar('d-1', 'archivar')).toMatchObject({ ok: false, codigo: 'ya_resuelta' });
  });
});
