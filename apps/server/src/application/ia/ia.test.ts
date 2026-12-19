import { describe, expect, it } from 'vitest';
import type { ConfigModelos } from '@jt/shared';
import { ALERTAS, AHORA, ids, prRemoto } from '../../../test/datos';
import { AlmacenMemoria, IaFalsa, PublicadorMemoria, RelojFijo } from '../../../test/dobles';
import { ErrorAccesoIA } from '../../ports/modelo-ia';
import { crearDespacharDecision } from '../despachar-decision';
import { crearProcesarEventoPr } from '../procesar-evento-pr';
import { crearRevisarAlertas } from '../revisar-alertas';
import { crearMonitorGithub } from '../monitor-github';
import { crearAsistente } from './asistente';
import { crearMonitorClaude } from './monitor-claude';
import { preguntasDeJunta } from '@jt/shared';
import { estimarTokens } from '../../domain/ia/prompt';

const MODELOS: ConfigModelos = {
  usos: {
    conversacion: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium', respaldo: ['claude-haiku-5-5'] },
    junta: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium', historialMaxTokens: 1500, aclaraciones: { maxPorRonda: 2, revision: { modelo: 'claude-sonnet-5-5', esfuerzo: 'low' } } },
    opinion: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    memoria: { modelo: 'claude-haiku-5-5', esfuerzo: 'low' },
    bandeja: { modelo: 'claude-haiku-5-5', esfuerzo: 'low' },
    verificacion: { modelo: 'claude-haiku-5-5', esfuerzo: 'low' },
    brief: { modelo: 'claude-sonnet-5-5', esfuerzo: 'high' },
    spec: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    implementacion: { modelo: 'claude-sonnet-5-5', esfuerzo: 'high' },
    escalado: { modelo: 'claude-opus-5-5', esfuerzo: 'medium' },
    revision: { modelo: 'claude-sonnet-5-5', esfuerzo: 'high' },
    suite: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    pr: { modelo: 'claude-sonnet-5-5', esfuerzo: 'low' },
    aporte: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    diseno: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    pruebas: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    plan: { modelo: 'claude-sonnet-5-5', esfuerzo: 'high' },
    seguridad: { modelo: 'claude-opus-5-5', esfuerzo: 'high' },
    hallazgo: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
    auditoria: { modelo: 'claude-opus-5-5', esfuerzo: 'medium' },
    diagnostico: { modelo: 'claude-sonnet-5-5', esfuerzo: 'medium' },
  },
  presupuesto: { sistema: 1200, fabrica: 500, memorias: 400, maxMemorias: 8, historial: 600, maxMensajes: 6, respuesta: 700 },
};

const PERSONAJES = {
  mariana: { id: 'mariana', nombre: 'Mariana', cargo: 'Coordinadora de RevOps', areaId: 'revops' as const, perfil: '<trabajo>\nCargo: RevOps.\n</trabajo>\n<conversacion>\nTono: enérgica.\n</conversacion>' },
  luisa: { id: 'luisa', nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' as const, perfil: '<trabajo>\nCargo: DevSecOps.\n</trabajo>\n<conversacion>\nTono: calmada.\n</conversacion>' },
  brayan: { id: 'brayan', nombre: 'Brayan', cargo: 'Coordinador de Calidad', areaId: 'qa' as const, perfil: '<trabajo>\nCargo: QA.\n</trabajo>\n<conversacion>\nTono: exigente.\n</conversacion>' },
  carolina: { id: 'carolina', nombre: 'Carolina', cargo: 'Especialista en diseño', areaId: 'producto' as const, perfil: '<trabajo>\nCargo: Diseño.\n</trabajo>\n<conversacion>\nTono: visual.\n</conversacion>' },
  juan: { id: 'juan', nombre: 'Juan', cargo: 'Asistente de Gerencia', areaId: 'gerencia' as const, perfil: '<trabajo>\nCargo: Asistente.\n</trabajo>\n<conversacion>\nTono: ordenado.\n</conversacion>' },
};
const BASE = 'Trabajas en JT Factory. Eres {{nombre}}, {{cargo}}.\nReglas: 1 o 2 párrafos.';
const COORDINADORES = { gerencia: 'juan', devsecops: 'luisa', revops: 'mariana', qa: 'brayan' };

/** Un servidor sobre un almacén: montarlo otra vez con el mismo almacén es reiniciarlo. */
function montar(opciones: { almacen?: AlmacenMemoria; ia?: IaFalsa | null; reloj?: RelojFijo; alertas?: typeof ALERTAS; entorno?: { apiKey?: boolean; tokenFecha?: string } } = {}) {
  const almacen = opciones.almacen ?? new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = opciones.reloj ?? new RelojFijo();
  const ia = opciones.ia === undefined ? new IaFalsa() : opciones.ia;
  const alertas = opciones.alertas ?? ALERTAS;
  const deps = { almacen, publicador, reloj, alertas, nuevoId: ids('x' + Math.random().toString(36).slice(2, 6)), coordinadorDe: (a: string) => COORDINADORES[a as keyof typeof COORDINADORES] ?? null };
  const github = crearMonitorGithub({ publicador, tieneToken: false });
  const monitor = crearMonitorClaude({
    almacen, publicador, reloj, alertas, ia, modelos: MODELOS, estado: github.estado,
    apiKey: !!opciones.entorno?.apiKey, tokenFecha: opciones.entorno?.tokenFecha ?? '2026-10-20',
  });
  const revisar = crearRevisarAlertas(deps, github, monitor);
  const asistente = crearAsistente({ ...deps, ia, modelos: MODELOS, promptBase: BASE, personajes: PERSONAJES, monitor, alCambiarAcceso: revisar });
  return { almacen, publicador, reloj, ia: ia as IaFalsa, monitor, revisar, asistente, deps, procesar: crearProcesarEventoPr(deps), despachar: crearDespacharDecision(deps) };
}

const fragmentos = () => {
  const partes: string[] = [];
  return { partes, alFragmento: (t: string) => partes.push(t) };
};

describe('los personajes recuerdan su trabajo en las corridas', () => {
  const sembrar = (s: ReturnType<typeof montar>) => s.almacen.guardar({
    peticiones: [{ id: 'p-6', texto: 'Agregar un botón para vaciar el carrito.', modo: 'ajuste', archivos: [], carrilId: 'nueva_funcion', areaDestinoId: 'producto', estado: 'terminada', fecha: '2026-10-19T09:00' }],
    corridas: [{
      id: 'c-6', carrilId: 'nueva_funcion', peticionId: 'p-6', repo: 'johan/prueba', pasoActual: 9, intentosPaso: 0, estado: 'terminada', tokens: 365000,
      inicio: '2026-10-19T09:00', fin: '2026-10-19T11:00', prNumero: 9, spec: '# Vaciar carrito\n- Confirmar antes de vaciar.',
      registro: [{ pasoId: 'nf-diseno', agenteId: 'carolina', inicio: '2026-10-19T09:30', fin: '2026-10-19T09:40', resultado: 'ok', resumen: 'Diseñó 3 pantallas en Stitch.', archivos: [], tokens: 9000 }],
    }],
  });

  it('Carolina recibe en <tu_trabajo> la corrida con su diseño, y en <tu_area> nada de fases', async () => {
    const s = montar();
    sembrar(s);
    await s.asistente.conversar('carolina', '¿Qué hiciste en la corrida del carrito?');
    const m = s.ia.llamadas[0].mensaje;
    expect(m).toContain('- c-6 · Nueva función · johan/prueba · terminada (PR #9) · 19 oct: «Agregar un botón para vaciar el carrito.»');
    expect(m).toContain('  · Carolina, diseño (listo): Diseñó 3 pantallas en Stitch.');
    expect(m).toContain('- Corridas en la fábrica ahora: ninguna en curso ni en cola.');
    expect(m).not.toMatch(/fase \d/i);
  });

  it('el chat lleva la herramienta consultar_corrida, que lee el detalle real de la corrida', async () => {
    const s = montar();
    sembrar(s);
    await s.asistente.conversar('carolina', 'Muéstrame la spec de c-6');
    const consultar = s.ia.originales[0].consultarCorrida!;
    expect(s.ia.llamadas[0]).toMatchObject({ conConsulta: true });
    expect(await consultar('c-6', 'spec')).toContain('- Confirmar antes de vaciar.');
    expect(await consultar('c-99', 'spec')).toBe('No existe la corrida c-99. Usa un id de <tu_trabajo>, por ejemplo c-6.');
  });
});

describe('chat con un personaje', () => {
  it('responde con streaming, con su prompt de sistema (base + perfil) y el modelo de data/modelos.json', async () => {
    const s = montar();
    s.ia.respuestas = ['Hola Johan, aquí Mariana. Vamos con todo.'];
    const f = fragmentos();
    const r = await s.asistente.conversar('mariana', '¿Cómo vamos?', f.alFragmento);
    expect(r.texto).toBe('Hola Johan, aquí Mariana. Vamos con todo.');
    expect(f.partes.join('')).toBe(r.texto);
    expect(f.partes.length).toBeGreaterThan(1);
    const l = s.ia.llamadas[0];
    expect(l).toMatchObject({ uso: 'conversacion', personajeId: 'mariana', modelo: MODELOS.usos.conversacion });
    expect(l.sistema).toContain('Eres Mariana, Coordinadora de RevOps.');
    expect(l.sistema).toContain('Tono: enérgica.');
    expect(l.mensaje).toContain('<fabrica>');
    expect(l.mensaje.trimEnd().endsWith('Johan: ¿Cómo vamos?')).toBe(true);
    const c = s.almacen.leerConversacion('mariana')!;
    expect(c.mensajes.map((m) => [m.rol, m.texto])).toEqual([['gerente', '¿Cómo vamos?'], ['coordinador', r.texto]]);
  });

  it('Luisa recibe el número real de PRs por revisar, y "sin dato" para errores en producción', async () => {
    const s = montar();
    s.procesar({ tipo: 'pr', pr: prRemoto() });
    s.procesar({ tipo: 'pr', pr: prRemoto({ numero: 8, url: 'https://github.com/johan/prueba/pull/8' }) });
    await s.asistente.conversar('luisa', '¿Cuántos PRs tengo por revisar?');
    const m = s.ia.llamadas[0].mensaje;
    expect(m).toContain('PRs por revisar: 2.');
    expect(m).toContain('Errores en producción: sin dato (Sentry todavía no está conectado).');
    expect(m).toContain('- PR #7 en johan/prueba');
  });

  it('el historial corto lleva los últimos 6 mensajes; lo anterior viaja como resumen hecho con Haiku', async () => {
    const s = montar();
    for (let i = 0; i < 3; i++) await s.asistente.conversar('mariana', `pregunta ${i}`);
    expect(s.ia.llamadas.every((l) => l.uso === 'conversacion')).toBe(true);   // 6 mensajes: caben todos
    // Con la 4.ª pregunta son 7: el primero sale de la ventana y se resume antes de responder.
    s.ia.respuestas = ['Resumen: hablaron de la pregunta 0.', 'Respuesta 3'];
    await s.asistente.conversar('mariana', 'pregunta 3');
    const [resumen, chat] = s.ia.llamadas.slice(-2);
    expect(resumen).toMatchObject({ uso: 'memoria', modelo: MODELOS.usos.memoria, personajeId: 'mariana' });
    expect(resumen.mensaje).toContain('pregunta 0');
    expect(chat.mensaje).toContain('<resumen_anterior>\nResumen: hablaron de la pregunta 0.');
    expect((chat.mensaje.match(/^(Johan|Mariana): /gm) ?? []).length).toBe(6);
    expect(chat.mensaje).not.toContain('Johan: pregunta 0');
    // La siguiente pregunta resume solo lo nuevo que salió, junto con el resumen anterior.
    s.ia.respuestas = ['Resumen: preguntas 0 y 1.', 'Respuesta 4'];
    await s.asistente.conversar('mariana', 'pregunta 4');
    const nuevo = s.ia.llamadas.at(-2)!;
    expect(nuevo.mensaje).toContain('Resumen: hablaron de la pregunta 0.');
    expect(nuevo.mensaje).toContain('pregunta 1');
  });

  it('solo conversan los personajes con perfil (no los figurantes ni Johan)', async () => {
    const s = montar();
    await expect(s.asistente.conversar('tester-1', 'hola')).rejects.toThrow('no conversa');
    expect(s.ia.llamadas).toEqual([]);
  });
});

describe('memoria', () => {
  it('al cerrar, Haiku resume la conversación y extrae hechos; tras reiniciar, Mariana los recuerda', async () => {
    const almacen = new AlmacenMemoria();
    const s = montar({ almacen });
    await s.asistente.conversar('mariana', 'Quiero lanzar la campaña de Delta en noviembre.');
    s.ia.respuestas = [JSON.stringify({ resumen: 'Johan quiere lanzar la campaña de Delta en noviembre.', hechos: ['Campaña de Delta en noviembre'], importancia: 4 })];
    const r = await s.asistente.cerrar('mariana');
    expect(r).toEqual({ memorias: 2 });
    expect(s.ia.llamadas.at(-1)).toMatchObject({ uso: 'memoria', modelo: MODELOS.usos.memoria });
    expect(almacen.leerConversacion('mariana')).toBeNull();

    // Otro día, otro proceso: las memorias viven en el almacén.
    const otro = montar({ almacen, reloj: new RelojFijo('2026-10-21T09:00') });
    await otro.asistente.conversar('mariana', '¿Te acuerdas de lo que hablamos?');
    const m = otro.ia.llamadas[0].mensaje;
    expect(m).toContain('<memorias>\n- 20 oct: Johan quiere lanzar la campaña de Delta en noviembre.');
    expect(m).toContain('Campaña de Delta en noviembre');
    expect(m).not.toContain('Quiero lanzar la campaña');          // la conversación vieja no viaja como historial
  });

  it('si el resumen no cumple el formato, reintenta una vez; si vuelve a fallar, guarda lo dicho sin inventar', async () => {
    const s = montar();
    await s.asistente.conversar('mariana', 'Revisa el presupuesto de la campaña.');
    s.ia.respuestas = ['esto no es JSON', 'tampoco'];
    const r = await s.asistente.cerrar('mariana');
    expect(r).toEqual({ memorias: 1 });
    expect(s.almacen.memorias[0]).toMatchObject({ tipo: 'resumen', coordinadorId: 'mariana' });
    expect(s.almacen.memorias[0].contenido).toContain('Revisa el presupuesto de la campaña.');
  });

  it('cerrar sin conversación abierta no llama a Claude', async () => {
    const s = montar();
    expect(await s.asistente.cerrar('mariana')).toEqual({ memorias: 0 });
    expect(s.ia.llamadas).toEqual([]);
  });

  it('las decisiones de Johan quedan como memoria del coordinador del área afectada', async () => {
    const s = montar();
    s.procesar({ tipo: 'pr', pr: prRemoto() });
    const d = s.almacen.decisiones[0];
    expect(await s.despachar(d.id, 'archivar')).toEqual({ ok: true });
    expect(s.almacen.memorias).toEqual([expect.objectContaining({ coordinadorId: 'luisa', tipo: 'decision' })]);
    expect(s.almacen.memorias[0].contenido).toContain('Johan eligió «Archivar»');
  });
});

describe('opinión formal', () => {
  const valida = { veredicto: 'dudosa', razones: ['El equipo está ocupado.'], riesgos: ['Retrasar el lanzamiento.'], recomendacion: 'Esperar una semana.' };

  it('responde JSON validado con Zod, con al menos un riesgo, y queda como memoria', async () => {
    const s = montar();
    s.ia.respuestas = ['Claro:\n```json\n' + JSON.stringify(valida) + '\n```'];
    const o = await s.asistente.opinion('mariana', 'Lanzar el chat con IA este mes');
    expect(o).toEqual(valida);
    expect(s.ia.llamadas[0]).toMatchObject({ uso: 'opinion', modelo: MODELOS.usos.opinion });
    expect(s.ia.llamadas[0].mensaje).toContain('Lanzar el chat con IA este mes');
    expect(s.almacen.memorias[0]).toMatchObject({ tipo: 'opinion', coordinadorId: 'mariana' });
  });

  it('si no cumple (por ejemplo, sin riesgos), reintenta una vez; si vuelve a fallar, lo dice', async () => {
    const s = montar();
    s.ia.respuestas = [JSON.stringify({ ...valida, riesgos: [] }), JSON.stringify(valida)];
    expect(await s.asistente.opinion('mariana', 'Idea')).toEqual(valida);
    expect(s.ia.llamadas).toHaveLength(2);
    expect(s.ia.llamadas[1].mensaje).toContain('no cumplió el formato');

    const t = montar();
    t.ia.respuestas = ['nada', 'nada'];
    await expect(t.asistente.opinion('mariana', 'Idea')).rejects.toThrow('no llegó en el formato');
  });

  it('sin idea explícita evalúa el último mensaje de Johan en la conversación', async () => {
    const s = montar();
    await s.asistente.conversar('mariana', 'Subir el precio del plan Pro.');
    s.ia.respuestas = [JSON.stringify(valida)];
    await s.asistente.opinion('mariana');
    expect(s.ia.llamadas.at(-1)!.mensaje).toContain('Subir el precio del plan Pro.');
  });
});

describe('junta con IA', () => {
  it('convocar: Johan y los participantes van a la sala (en_junta); la junta se guarda', () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana', 'luisa', 'brayan'], 'Lanzamiento de Delta');
    expect(j).toMatchObject({ estado: 'convocando', participantes: ['mariana', 'luisa', 'brayan'], tema: 'Lanzamiento de Delta' });
    expect(s.almacen.leerJuntaActiva()!.id).toBe(j.id);
    const movidos = s.publicador.mensajes.filter((m) => m.tipo === 'personaje.estado').map((m) => m.tipo === 'personaje.estado' && `${m.id}:${m.estado}`);
    expect(movidos).toEqual(['johan:en_junta', 'mariana:en_junta', 'luisa:en_junta', 'brayan:en_junta']);
    expect(() => s.asistente.convocar(['juan'])).toThrow('Ya hay una junta');
  });

  it('cada participante responde en orden, desde su área (su perfil y su contexto), con streaming', async () => {
    const s = montar();
    s.procesar({ tipo: 'pr', pr: prRemoto() });
    const j = s.asistente.convocar(['mariana', 'luisa', 'brayan'], 'Lanzamiento');
    s.ia.respuestas = ['Mariana opina.', 'Luisa opina.', 'Brayan opina.'];
    const turnos: string[] = [];
    await s.asistente.mensajeJunta(j.id, '¿Lanzamos el viernes?', (autorId, t) => { if (!turnos.includes(autorId)) turnos.push(autorId); void t; }, { aclaraciones: false });
    expect(turnos).toEqual(['mariana', 'luisa', 'brayan']);
    expect(s.ia.llamadas.map((l) => [l.uso, l.personajeId])).toEqual([['junta', 'mariana'], ['junta', 'luisa'], ['junta', 'brayan']]);
    expect(s.ia.llamadas[1].sistema).toContain('Eres Luisa');
    expect(s.ia.llamadas[1].mensaje).toContain('PRs por revisar: 1.');
    expect(s.ia.llamadas[1].mensaje).toContain('Mariana: Mariana opina.');      // oye lo que dijeron antes
    const guardada = s.almacen.leerJunta(j.id)!;
    expect(guardada.mensajes.map((m) => m.autorId)).toEqual(['johan', 'mariana', 'luisa', 'brayan']);
  });

  const RESUMEN = JSON.stringify({
    tema: 'Lanzamiento', aportes: [{ areaId: 'revops', aporte: 'La campaña está lista.' }, { areaId: 'devsecops', aporte: 'El pipeline está en verde.' }],
    acuerdos: ['Lanzar el lunes'], pendientes: ['Aprobar el presupuesto de la campaña'],
  });

  /** Una junta con una ronda de mensajes, lista para terminar. */
  async function juntaConMensajes(s: ReturnType<typeof montar>) {
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Lanzamiento');
    s.ia.respuestas = ['La campaña está lista.', 'El pipeline está en verde.'];
    await s.asistente.mensajeJunta(j.id, '¿Lanzamos?');
    s.publicador.mensajes = [];
    s.ia.llamadas = [];
    return j;
  }

  it('terminar: vuelven a su puesto al instante, sin discurso de cierre; el resumen se genera en segundo plano', async () => {
    const s = montar();
    const j = await juntaConMensajes(s);
    s.ia.respuestas = [RESUMEN];
    const { junta, resumen } = s.asistente.terminarJunta(j.id);
    expect(junta).toMatchObject({ estado: 'terminada', fin: AHORA, resumenEstado: 'generando' });
    expect(junta.mensajes.map((m) => m.autorId)).toEqual(['johan', 'mariana', 'luisa']);     // nadie habla al cerrar
    const estados = s.publicador.mensajes.filter((m) => m.tipo === 'personaje.estado').map((m) => m.tipo === 'personaje.estado' && `${m.id}:${m.estado}`);
    expect(estados).toEqual(['johan:inactivo', 'mariana:inactivo', 'luisa:inactivo']);
    expect(s.almacen.leerJuntaActiva()).toBeNull();

    const final = await resumen;
    expect(s.ia.llamadas.map((l) => [l.uso, l.personajeId, l.modelo])).toEqual([['memoria', undefined, MODELOS.usos.memoria]]);  // Haiku, esfuerzo bajo
    expect(s.ia.llamadas[0].mensaje).toContain('Mariana: La campaña está lista.');
    expect(final).toMatchObject({ resumenEstado: 'listo', resumen: { tema: 'Lanzamiento', acuerdos: ['Lanzar el lunes'], pendientes: ['Aprobar el presupuesto de la campaña'] } });
    expect(final.resumen!.participantes.map((p) => p.id)).toEqual(['mariana', 'luisa']);
    expect(s.almacen.leerJunta(j.id)).toEqual(final);
    expect(s.publicador.ultimo('junta.actualizada')!.junta).toEqual(final);
    expect(s.almacen.memorias.map((m) => m.coordinadorId)).toEqual(['mariana', 'luisa']);
    expect(s.almacen.memorias[0].contenido).toContain('Acuerdos: Lanzar el lunes.');
  });

  it('si el resumen no cumple el formato tras un reintento, la junta queda sin resumen y con su conversación', async () => {
    const s = montar();
    const j = await juntaConMensajes(s);
    s.ia.respuestas = ['no es JSON', '{"tema": "x"}'];
    const final = await s.asistente.terminarJunta(j.id).resumen;
    expect(s.ia.llamadas).toHaveLength(2);
    expect(final).toMatchObject({ estado: 'terminada', resumenEstado: 'no_disponible', resumenMotivo: 'El resumen no llegó en el formato esperado.' });
    expect(final.resumen).toBeUndefined();
    expect(final.mensajes).toHaveLength(3);
    expect(s.almacen.memorias).toEqual([]);
  });

  it('sin intervenciones o sin IA no hay resumen ni llamadas, y se dice por qué', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana'], 'Nada');
    const sinMensajes = await s.asistente.terminarJunta(j.id).resumen;
    expect(sinMensajes).toMatchObject({ resumenEstado: 'no_disponible', resumenMotivo: 'Nadie intervino en la junta.' });

    const apagada = montar({ entorno: { apiKey: true } });
    const k = apagada.asistente.convocar(['mariana'], 'Algo');
    apagada.almacen.guardar({ juntas: [{ ...apagada.almacen.leerJunta(k.id)!, mensajes: [{ rol: 'coordinador', autorId: 'mariana', texto: 'Hola', fecha: AHORA }] }] });
    const sinIa = await apagada.asistente.terminarJunta(k.id).resumen;
    expect(sinIa.resumenEstado).toBe('no_disponible');
    expect(sinIa.resumenMotivo).toContain('ANTHROPIC_API_KEY');
    expect(s.ia.llamadas).toEqual([]);
    expect(apagada.ia.llamadas).toEqual([]);
  });

  it('un resumen que quedó a medias por un reinicio se marca sin resumen al arrancar, sin volver a gastar el plan', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana'], 'Reinicio');
    s.almacen.guardar({ juntas: [{ ...s.almacen.leerJunta(j.id)!, estado: 'terminada', fin: AHORA, resumenEstado: 'generando' }] });
    const reiniciado = montar({ almacen: s.almacen });
    reiniciado.asistente.alArrancar();
    expect(s.almacen.leerJunta(j.id)).toMatchObject({ resumenEstado: 'no_disponible', resumenMotivo: 'El servidor se reinició antes de terminar el resumen.' });
    expect(reiniciado.ia.llamadas).toEqual([]);
  });

  it('"Generar resumen" lo pide a mano para una junta sin resumen; sin intervenciones o con resumen, no', async () => {
    const s = montar();
    const j = await juntaConMensajes(s);
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;                 // falló: queda sin resumen
    s.ia.llamadas = [];
    s.publicador.mensajes = [];

    s.ia.respuestas = [RESUMEN];
    const { junta, resumen } = s.asistente.generarResumen(j.id);
    expect(junta).toMatchObject({ resumenEstado: 'generando' });
    expect(junta.resumenMotivo).toBeUndefined();
    expect(s.publicador.ultimo('junta.actualizada')!.junta.resumenEstado).toBe('generando');
    const final = await resumen;
    expect(s.ia.llamadas.map((l) => [l.uso, l.modelo])).toEqual([['memoria', MODELOS.usos.memoria]]);
    expect(final).toMatchObject({ resumenEstado: 'listo', resumen: { acuerdos: ['Lanzar el lunes'] } });
    expect(s.almacen.leerJunta(j.id)!.resumenEstado).toBe('listo');
    expect(s.almacen.memorias.map((m) => m.coordinadorId)).toEqual(['mariana', 'luisa']);

    expect(() => s.asistente.generarResumen(j.id)).toThrow('ya tiene resumen');
    const vacia = s.asistente.convocar(['mariana'], 'Nada');
    await s.asistente.terminarJunta(vacia.id).resumen;
    expect(() => s.asistente.generarResumen(vacia.id)).toThrow('Nadie intervino');
    const activa = s.asistente.convocar(['luisa'], 'En curso');
    expect(() => s.asistente.generarResumen(activa.id)).toThrow('no ha terminado');
    expect(() => s.asistente.generarResumen('j-no-existe')).toThrow('no existe');
  });

  it('"Generar resumen" sin IA disponible avisa por qué y no llama; nunca se reintenta solo', async () => {
    const s = montar();
    const j = await juntaConMensajes(s);
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    s.ia.llamadas = [];
    // Reiniciar no lo reintenta.
    const reiniciado = montar({ almacen: s.almacen });
    reiniciado.asistente.alArrancar();
    expect(reiniciado.ia.llamadas).toEqual([]);
    expect(s.almacen.leerJunta(j.id)!.resumenEstado).toBe('no_disponible');
    // Con ANTHROPIC_API_KEY no hay IA: error claro, sin llamadas.
    const apagada = montar({ almacen: s.almacen, entorno: { apiKey: true } });
    expect(() => apagada.asistente.generarResumen(j.id)).toThrow('ANTHROPIC_API_KEY');
    expect(apagada.ia.llamadas).toEqual([]);
    expect(s.almacen.leerJunta(j.id)!.resumenEstado).toBe('no_disponible');
  });

  it('eliminar una junta borra la junta, sus mensajes, su resumen y las memorias que dejó; nada más', async () => {
    const s = montar();
    const j = await juntaConMensajes(s);
    s.ia.respuestas = [RESUMEN];
    await s.asistente.terminarJunta(j.id).resumen;
    s.reloj.fecha = '2026-10-21T09:00';
    const otra = await juntaConMensajes(s);
    s.ia.respuestas = [RESUMEN];
    await s.asistente.terminarJunta(otra.id).resumen;
    s.ia.respuestas = ['Hola Johan.', JSON.stringify({ resumen: 'Hablamos de precios.', hechos: [], importancia: 3 })];
    await s.asistente.conversar('mariana', 'Hola');
    await s.asistente.cerrar('mariana');
    const antes = s.almacen.memorias.length;
    const deLaJunta = s.almacen.memorias.filter((m) => m.origenId === j.id);
    expect(deLaJunta.map((m) => m.coordinadorId)).toEqual(['mariana', 'luisa']);
    s.publicador.mensajes = [];
    s.ia.llamadas = [];

    expect(s.asistente.eliminarJunta(j.id)).toEqual({ memorias: 2 });
    expect(s.almacen.leerJunta(j.id)).toBeNull();
    expect(s.asistente.historialJuntas().map((h) => h.id)).toEqual([otra.id]);
    expect(s.almacen.memorias).toHaveLength(antes - 2);
    expect(s.almacen.memorias.some((m) => m.origenId === j.id)).toBe(false);
    expect(s.almacen.memorias.filter((m) => m.origenId === otra.id)).toHaveLength(2);    // las de otra junta quedan
    expect(s.almacen.memorias.some((m) => m.contenido === 'Hablamos de precios.')).toBe(true);   // y las del chat
    expect(s.publicador.ultimo('junta.eliminada')).toEqual({ tipo: 'junta.eliminada', id: j.id });
    expect(s.ia.llamadas).toEqual([]);

    // El borrado queda en el registro de eventos, sin el contenido.
    const evento = s.almacen.eventos.find((e) => e.tipo === 'junta.eliminada')!;
    expect(evento.payload).toEqual({ id: j.id, inicio: j.inicio, participantes: ['mariana', 'luisa'], mensajes: 3, memorias: 2 });
    const texto = JSON.stringify(evento.payload);
    for (const contenido of ['Lanzamiento', 'campaña', '¿Lanzamos?', 'Lanzar el lunes']) expect(texto).not.toContain(contenido);

    expect(() => s.asistente.eliminarJunta(j.id)).toThrow('no existe');
  });

  it('una junta en curso no se puede eliminar', () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana'], 'En curso');
    expect(() => s.asistente.eliminarJunta(j.id)).toThrow('en curso');
    expect(s.almacen.leerJunta(j.id)).not.toBeNull();
    expect(s.almacen.eventos.some((e) => e.tipo === 'junta.eliminada')).toBe(false);
  });

  it('el historial de juntas va de la más reciente a la más antigua y abrirlo no llama a la IA', async () => {
    const s = montar();
    const vieja = await juntaConMensajes(s);
    s.ia.respuestas = [RESUMEN];
    await s.asistente.terminarJunta(vieja.id).resumen;
    s.reloj.fecha = '2026-10-21T15:00';
    const nueva = s.asistente.convocar(['luisa'], 'Seguridad');
    await s.asistente.terminarJunta(nueva.id).resumen;
    s.ia.llamadas = [];

    expect(s.asistente.historialJuntas().map((h) => [h.id, h.tema, h.participantes])).toEqual([
      [nueva.id, 'Seguridad', ['luisa']], [vieja.id, 'Lanzamiento', ['mariana', 'luisa']],
    ]);
    const detalle = s.asistente.junta(vieja.id);
    expect(detalle.mensajes).toHaveLength(3);
    expect(detalle.resumen!.aportes).toHaveLength(2);
    expect(() => s.asistente.junta('j-no-existe')).toThrow('no existe');
    expect(s.ia.llamadas).toEqual([]);
  });
});

describe('aclaraciones entre áreas en la junta', () => {
  const REVISION_NULA = JSON.stringify({ pregunta: null, para: null, cita: null, impacto: null, motivo: null });

  /** Junta de tres con una ronda: cada uno responde y luego viene la revisión. */
  function ronda(s: ReturnType<typeof montar>, revisiones: string[], extra: string[] = []) {
    const j = s.asistente.convocar(['mariana', 'luisa', 'brayan'], 'Lanzamiento');
    s.ia.respuestas = [
      'La campaña está lista para el viernes.',
      'El pipeline está en verde y el PR de pagos sigue abierto.',
      'Faltan pruebas del pago con tarjeta.',
      ...revisiones, ...extra,
    ];
    s.ia.llamadas = [];
    return j;
  }

  it('después de que todos responden, cada uno revisa; pasa la pregunta crítica y el preguntado responde con streaming', async () => {
    const s = montar();
    const j = ronda(s, [
      JSON.stringify({ pregunta: '¿Lanzar con el PR de pagos abierto cambia la fecha?', para: 'luisa', cita: 'el PR de pagos sigue abierto', impacto: 5, motivo: 'plazo' }),
      REVISION_NULA,
      JSON.stringify({ pregunta: '¿Qué es una campaña?', para: 'mariana', cita: 'La campaña está lista', impacto: 2, motivo: 'curiosidad' }),
    ], ['Sí: sin ese PR fusionado no despliego el viernes.']);
    const fragmentos: string[] = [];
    const eventos: string[] = [];
    const final = await s.asistente.mensajeJunta(j.id, '¿Lanzamos el viernes?', (autorId, t, paraId) => {
      const clave = `${autorId}${paraId ? `→${paraId}` : ''}`;
      if (!fragmentos.includes(clave)) fragmentos.push(clave);
      void t;
    }, { alRevision: () => eventos.push('revision'), alPregunta: (m) => eventos.push(`pregunta ${m.autorId}→${m.paraId}`) });

    // Orden: los tres turnos, las tres revisiones y la respuesta del preguntado. Sin repreguntas.
    expect(s.ia.llamadas.map((l) => [l.personajeId, l.modelo])).toEqual([
      ['mariana', MODELOS.usos.junta], ['luisa', MODELOS.usos.junta], ['brayan', MODELOS.usos.junta],
      ['mariana', MODELOS.usos.junta.aclaraciones.revision], ['luisa', MODELOS.usos.junta.aclaraciones.revision], ['brayan', MODELOS.usos.junta.aclaraciones.revision],
      ['luisa', MODELOS.usos.conversacion],
    ]);
    expect(s.ia.llamadas.every((l) => l.uso === 'junta')).toBe(true);           // todo cuenta en "Juntas"
    expect(s.ia.llamadas[3].mensaje).toContain('Luisa (luisa, área devsecops): El pipeline está en verde');
    // La revisión usa un prompt de sistema corto: sin el prompt base de conversación ni el tono.
    expect(s.ia.llamadas[3].sistema).toContain('Eres Mariana, Coordinadora de RevOps, del área revops de JT Factory.');
    expect(s.ia.llamadas[3].sistema).not.toContain('Tono');
    expect(s.ia.llamadas[3].sistema).not.toContain('1 o 2 párrafos');
    expect(s.ia.llamadas[6].mensaje).toContain('¿Lanzar con el PR de pagos abierto cambia la fecha?');
    expect(s.ia.llamadas[6].sistema).toContain('Eres Luisa');
    expect(eventos).toEqual(['revision', 'pregunta mariana→luisa']);
    expect(fragmentos).toEqual(['mariana', 'luisa', 'brayan', 'luisa→mariana']);

    expect(final.mensajes.slice(-2)).toEqual([
      { rol: 'coordinador', autorId: 'mariana', paraId: 'luisa', aclaracion: 'pregunta', texto: '¿Lanzar con el PR de pagos abierto cambia la fecha?', fecha: AHORA },
      { rol: 'coordinador', autorId: 'luisa', paraId: 'mariana', aclaracion: 'respuesta', texto: 'Sí: sin ese PR fusionado no despliego el viernes.', fecha: AHORA },
    ]);
    expect(s.almacen.leerJunta(j.id)!.mensajes).toHaveLength(6);
    // La respuesta de una aclaración es corta: primero lo que se pregunta, luego 3 o 4 frases como máximo.
    expect(s.ia.llamadas[6].mensaje).toContain('Empieza con la respuesta directa a la pregunta');
    expect(s.ia.llamadas[6].mensaje).toContain('como máximo 3 o 4 frases');
    expect(s.ia.llamadas[0].mensaje).not.toContain('respuesta directa');            // el turno normal no cambia
    expect(s.publicador.ultimo('consumo.actualizado')!.consumo.porUso).toEqual({ junta: 7 * 1300 });
  });

  it('lo normal: nadie tiene nada crítico y la conversación vuelve a Johan sin más llamadas', async () => {
    const s = montar();
    const j = ronda(s, [REVISION_NULA, 'esto no es JSON', REVISION_NULA]);
    const final = await s.asistente.mensajeJunta(j.id, '¿Lanzamos?');
    expect(s.ia.llamadas).toHaveLength(6);
    expect(final.mensajes.map((m) => m.autorId)).toEqual(['johan', 'mariana', 'luisa', 'brayan']);
  });

  it('con el interruptor apagado no hay revisión', async () => {
    const s = montar();
    const j = ronda(s, []);
    let revisaron = false;
    await s.asistente.mensajeJunta(j.id, '¿Lanzamos?', undefined, { aclaraciones: false, alRevision: () => { revisaron = true; } });
    expect(s.ia.llamadas).toHaveLength(3);
    expect(revisaron).toBe(false);
  });

  it('con un solo participante no hay a quién preguntarle: no se revisa', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana'], 'Sola');
    s.ia.llamadas = [];
    await s.asistente.mensajeJunta(j.id, 'Hola');
    expect(s.ia.llamadas).toHaveLength(1);
  });

  it('máximo 2 por ronda (data/modelos.json): pasan las de mayor impacto', async () => {
    const s = montar();
    const j = ronda(s, [
      JSON.stringify({ pregunta: 'P de Mariana', para: 'luisa', cita: 'el PR de pagos sigue abierto', impacto: 4, motivo: 'plazo' }),
      JSON.stringify({ pregunta: 'P de Luisa', para: 'brayan', cita: 'pruebas del pago con tarjeta', impacto: 5, motivo: 'riesgo' }),
      JSON.stringify({ pregunta: 'P de Brayan', para: 'mariana', cita: 'lista para el viernes', impacto: 4, motivo: 'plazo' }),
    ], ['Respuesta de Brayan.', 'Respuesta de Luisa.']);
    const final = await s.asistente.mensajeJunta(j.id, '¿Lanzamos?');
    expect(final.mensajes.slice(4).map((m) => `${m.autorId}→${m.paraId}: ${m.texto}`)).toEqual([
      'luisa→brayan: P de Luisa', 'brayan→luisa: Respuesta de Brayan.',
      'mariana→luisa: P de Mariana', 'luisa→mariana: Respuesta de Luisa.',
    ]);
    expect(s.ia.llamadas).toHaveLength(8);
  });
});

describe('propuestas en el chat y en las juntas', () => {
  const CON_PROPUESTA = 'Conviene lanzar en noviembre, con la campaña lista.\n\nPROPUESTA: Lanzar la campaña de Delta el 3 de noviembre.';

  it('una PROPUESTA en el chat crea una decisión del área de quien la hizo, con el enlace a la conversación', async () => {
    const s = montar();
    s.ia.respuestas = [CON_PROPUESTA];
    const r = await s.asistente.conversar('mariana', '¿Cuándo lanzamos?');
    expect(r.texto).toBe(CON_PROPUESTA);                                    // el mensaje queda completo
    const c = s.almacen.leerConversacion('mariana')!;
    const d = s.almacen.decisiones.find((x) => x.tipo === 'propuesta')!;
    expect(d).toMatchObject({
      estado: 'pendiente', areaOrigenId: 'revops', titulo: 'Propuesta de Mariana: Lanzar la campaña de Delta el 3 de noviembre.',
      origen: { tipo: 'conversacion', id: c.id, personajeId: 'mariana' },
    });
    expect(d.opciones.map((o) => o.accion)).toEqual(['aprobar_propuesta', 'rechazar_propuesta', 'crear_peticion']);
    expect(s.publicador.ultimo('decision.nueva')!.decision.id).toBe(d.id);
    expect(s.publicador.ultimo('metricas.actualizadas')!.metricas.esperanAJohan).toBe(1);
    expect(s.almacen.actividad[0]).toMatchObject({ areaId: 'revops', texto: `Llegó a la bandeja: ${d.titulo}`, etiqueta: 'DECISIÓN' });

    // Si la repite, no se duplica.
    s.ia.respuestas = [CON_PROPUESTA];
    await s.asistente.conversar('mariana', '¿Seguro?');
    expect(s.almacen.decisiones.filter((x) => x.tipo === 'propuesta')).toHaveLength(1);
  });

  it('sin la línea PROPUESTA no se crea nada', async () => {
    const s = montar();
    s.ia.respuestas = ['Mi propuesta: esperar una semana, pero lo decides tú.'];
    await s.asistente.conversar('mariana', 'Hola');
    expect(s.almacen.decisiones).toEqual([]);
  });

  it('la conversación de origen se puede leer (para el enlace de la tarjeta), aunque ya esté cerrada', async () => {
    const s = montar();
    s.ia.respuestas = [CON_PROPUESTA, JSON.stringify({ resumen: 'x', hechos: [], importancia: 2 })];
    await s.asistente.conversar('mariana', '¿Cuándo lanzamos?');
    const id = s.almacen.leerConversacion('mariana')!.id;
    await s.asistente.cerrar('mariana');
    expect(s.asistente.conversacion(id).mensajes.map((m) => m.rol)).toEqual(['gerente', 'coordinador']);
    expect(() => s.asistente.conversacion('c-no-existe')).toThrow('no existe');
  });
});

describe('propuestas y preguntas para Johan en las juntas', () => {
  const PROP_MARIANA = 'La campaña está lista.\nPROPUESTA: Lanzar la campaña el viernes con descuento.';
  const PROP_LUISA = 'Prefiero el lunes.\nPROPUESTA: Lanzar el lunes temprano.\nPREGUNTA PARA JOHAN: ¿Aprobamos la ventana del lunes?';
  const turnosDeJunta = (s: ReturnType<typeof montar>) => s.ia.llamadas.filter((l) => l.uso === 'junta');
  const RESUMEN = JSON.stringify({ tema: 'Lanzamiento', aportes: [{ areaId: 'revops', aporte: 'Campaña lista.' }], acuerdos: [], pendientes: [] });
  async function juntaConMensajes(s: ReturnType<typeof montar>) {
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Lanzamiento');
    s.ia.respuestas = ['La campaña está lista.', 'El pipeline está en verde.'];
    await s.asistente.mensajeJunta(j.id, '¿Lanzamos?', undefined, { aclaraciones: false });
    s.ia.llamadas = [];
    return j;
  }

  async function juntaConPropuestas(s: ReturnType<typeof montar>) {
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Lanzamiento');
    s.ia.respuestas = [PROP_MARIANA, PROP_LUISA];
    await s.asistente.mensajeJunta(j.id, '¿Lanzamos el viernes?', undefined, { aclaraciones: false });
    return j;
  }

  it('durante la junta las propuestas no crean decisiones; el turno pide marcar las preguntas para Johan', async () => {
    const s = montar();
    await juntaConPropuestas(s);
    expect(s.almacen.decisiones).toEqual([]);
    expect(s.publicador.ultimo('decision.nueva')).toBeUndefined();
    expect(turnosDeJunta(s)[0].mensaje).toContain('PREGUNTA PARA JOHAN:');
  });

  it('al terminar: una sola tarjeta con las propuestas fusionadas por Haiku, las preguntas pendientes y un solo hito', async () => {
    const s = montar();
    const j = await juntaConPropuestas(s);
    s.publicador.mensajes = [];
    s.ia.respuestas = [JSON.stringify({
      tema: 'Lanzamiento', aportes: [{ areaId: 'revops', aporte: 'Campaña lista.' }], acuerdos: [], pendientes: [],
      propuestas: [
        { texto: 'Lanzar la campaña el viernes con descuento.', autores: ['mariana'], matices: [] },
        { texto: 'Lanzar el lunes temprano.', autores: ['luisa'], matices: [{ personajeId: 'luisa', matiz: 'ventana del lunes' }] },
      ],
    })];
    await s.asistente.terminarJunta(j.id).resumen;
    expect(s.ia.llamadas.at(-1)!.mensaje).toContain('<propuestas>');
    const tarjetas = s.almacen.decisiones.filter((d) => d.tipo === 'propuesta');
    expect(tarjetas).toHaveLength(1);
    expect(tarjetas[0]).toMatchObject({
      titulo: 'Propuestas de la junta «Lanzamiento»', origen: { tipo: 'junta', id: j.id },
      preguntas: [{ indice: 2, autorId: 'luisa', texto: '¿Aprobamos la ventana del lunes?' }],
    });
    expect(tarjetas[0].items!.map((i) => i.texto)).toEqual(['Lanzar la campaña el viernes con descuento.', 'Lanzar el lunes temprano.']);
    expect(s.publicador.ultimo('decision.nueva')!.decision.id).toBe(tarjetas[0].id);
    expect(s.publicador.ultimo('metricas.actualizadas')!.metricas.esperanAJohan).toBe(1);
    // Actividad: un solo hito (no una línea por propuesta).
    const hito = 'Junta terminada «Lanzamiento»: 2 propuestas y 1 pregunta pendiente.';
    expect(s.almacen.actividad.filter((a) => a.fecha === AHORA).map((a) => a.texto)).toEqual([hito]);
    expect(s.publicador.ultimo('notificacion')).toMatchObject({ areaId: 'gerencia', texto: hito });
  });

  it('una junta sin propuestas ni preguntas pendientes no deja tarjeta (sí su hito)', async () => {
    const s = montar();
    const j = await juntaConMensajes(s);
    s.ia.respuestas = [RESUMEN];
    await s.asistente.terminarJunta(j.id).resumen;
    expect(s.almacen.decisiones).toEqual([]);
    expect(s.almacen.actividad[0].texto).toBe('Junta terminada «Lanzamiento»: sin propuestas ni preguntas pendientes.');
  });

  it('sin IA al terminar, la tarjeta sale al instante con las propuestas tal cual', async () => {
    const s = montar({ entorno: { apiKey: true } });
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Lanzamiento');
    s.almacen.guardar({ juntas: [{ ...s.almacen.leerJunta(j.id)!, mensajes: [
      { rol: 'gerente', autorId: 'johan', texto: '¿Lanzamos?', fecha: AHORA },
      { rol: 'coordinador', autorId: 'mariana', texto: PROP_MARIANA, fecha: AHORA },
    ] }] });
    s.asistente.terminarJunta(j.id);
    const d = s.almacen.decisiones.find((x) => x.tipo === 'propuesta')!;
    expect(d.items!.map((i) => [i.autores, i.texto])).toEqual([[['mariana'], 'Lanzar la campaña el viernes con descuento.']]);
    expect(s.ia.llamadas).toEqual([]);
  });

  it('si el resumen falla, la tarjeta sale sin fusionar; generar el resumen después no la duplica', async () => {
    const s = montar();
    const j = await juntaConPropuestas(s);
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'propuesta')).toHaveLength(1);
    s.ia.respuestas = [RESUMEN];
    await s.asistente.generarResumen(j.id).resumen;
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'propuesta')).toHaveLength(1);
  });

  it('con "@Nombre" responden solo los mencionados, en su orden, sin ronda de aclaraciones', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana', 'luisa', 'brayan'], 'Lanzamiento');
    s.ia.llamadas = [];
    const final = await s.asistente.mensajeJunta(j.id, '@Brayan y @Mariana, ¿llegan al viernes?');
    expect(s.ia.llamadas.map((l) => l.personajeId)).toEqual(['brayan', 'mariana']);
    expect(final.mensajes[0]).toMatchObject({ rol: 'gerente', menciones: ['brayan', 'mariana'] });
    expect(final.mensajes.slice(1).map((m) => m.autorId)).toEqual(['brayan', 'mariana']);
  });

  it('responder una pregunta con el botón (respondeA) la deja respondida; un índice que no es pregunta se ignora', async () => {
    const s = montar();
    const j = await juntaConPropuestas(s);
    s.ia.respuestas = ['Entendido.'];
    const final = await s.asistente.mensajeJunta(j.id, '@Luisa sí, aprobada.', undefined, { respondeA: 2 });
    expect(final.mensajes[3]).toMatchObject({ rol: 'gerente', respondeA: 2, menciones: ['luisa'] });
    s.ia.respuestas = ['Ok.'];
    const otra = await s.asistente.mensajeJunta(j.id, '@Luisa gracias', undefined, { respondeA: 1 });       // 1 no es una pregunta
    expect(otra.mensajes.at(-2)!.respondeA).toBeUndefined();
    s.ia.respuestas = [RESUMEN];
    await s.asistente.terminarJunta(j.id).resumen;
    expect(s.almacen.decisiones.find((d) => d.tipo === 'propuesta')!.preguntas).toEqual([]);
  });
});

describe('juntas: supuestos, preguntas en el contexto y métricas de la ronda', () => {
  it('cada participante recibe las preguntas abiertas y los supuestos de la junta', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Piloto');
    s.ia.respuestas = ['Va.\nPREGUNTA PARA JOHAN: ¿Cuál es el presupuesto de la campaña?\nSUPUESTO: piloto con 20 clientes.', 'Ok.'];
    await s.asistente.mensajeJunta(j.id, '¿Hacemos un piloto?', undefined, { aclaraciones: false });
    const luisa = s.ia.llamadas.find((l) => l.personajeId === 'luisa')!.mensaje;
    expect(luisa).toContain('- Mariana: ¿Cuál es el presupuesto de la campaña?');
    expect(luisa).toContain('- Mariana: piloto con 20 clientes.');
  });

  it('todos los de una ronda ven las mismas métricas (las del inicio de la ronda)', async () => {
    const s = montar({ alertas: { ...ALERTAS, usoPlanTopeSemanal: 10_000 } });
    const j = s.asistente.convocar(['mariana', 'luisa', 'brayan'], 'Cifras');
    s.ia.llamadas = [];
    await s.asistente.mensajeJunta(j.id, '¿Cómo vamos?', undefined, { aclaraciones: false });
    const uso = s.ia.llamadas.map((l) => /Uso del plan: ([^.]+)\./.exec(l.mensaje)?.[1]);
    expect(new Set(uso).size).toBe(1);
    // Y en la ronda siguiente, ya con lo que se consumió.
    s.ia.llamadas = [];
    await s.asistente.mensajeJunta(j.id, '¿Y ahora?', undefined, { aclaraciones: false });
    expect(/Uso del plan: ([^.]+)\./.exec(s.ia.llamadas[0].mensaje)?.[1]).not.toBe(uso[0]);
  });

  it('al terminar, la tarjeta trae los supuestos usados', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana'], 'Piloto');
    s.ia.respuestas = ['Va.\nSUPUESTO: piloto con 20 clientes.\nPROPUESTA: Lanzar el piloto.'];
    await s.asistente.mensajeJunta(j.id, '¿Hacemos un piloto?', undefined, { aclaraciones: false });
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    expect(s.almacen.decisiones.find((d) => d.tipo === 'propuesta')!.supuestos).toEqual([{ autorId: 'mariana', texto: 'piloto con 20 clientes.' }]);
  });
});

describe('caché: el prefijo fijo del prompt', () => {
  it('el prompt de sistema de un personaje es idéntico entre llamadas y no lleva hora ni métricas; lo variable va en el mensaje', async () => {
    const s = montar({ alertas: { ...ALERTAS, usoPlanTopeSemanal: 10_000 } });
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Caché');
    await s.asistente.mensajeJunta(j.id, 'Primera ronda', undefined, { aclaraciones: false });
    s.reloj.fecha = '2026-10-20T11:30';
    await s.asistente.mensajeJunta(j.id, 'Segunda ronda', undefined, { aclaraciones: false });
    await s.asistente.conversar('mariana', 'Y en el chat');
    const deMariana = s.ia.llamadas.filter((l) => l.personajeId === 'mariana');
    expect(deMariana).toHaveLength(3);
    expect(new Set(deMariana.map((l) => l.sistema)).size).toBe(1);                 // mismo prefijo en junta y chat
    for (const l of deMariana) {
      expect(l.sistema).not.toMatch(/\d{2}:\d{2}|Uso del plan|<fabrica>|<memorias>/);
      expect(l.mensaje).toContain('<fabrica>');
    }
    expect(deMariana[0].mensaje).not.toBe(deMariana[1].mensaje);                     // lo que cambia va en el mensaje
  });
});

describe('opinión formal desde una tarjeta de la bandeja', () => {
  it('la idea es la tarjeta con su contexto (más el matiz); la opinión queda en la tarjeta y en la memoria', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Piloto');
    s.ia.respuestas = ['Va.\nSUPUESTO: tope de 500 USD.\nPROPUESTA: Piloto con 20 clientes.', 'Ok.\nPREGUNTA PARA JOHAN: ¿Apruebas la ventana del lunes?'];
    await s.asistente.mensajeJunta(j.id, '¿Hacemos un piloto?', undefined, { aclaraciones: false });
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    const tarjeta = s.almacen.decisiones.find((d) => d.tipo === 'propuesta')!;
    s.publicador.mensajes = [];
    s.ia.respuestas = [JSON.stringify({
      veredicto: 'dudosa', razones: ['Falta la ventana.'], riesgos: ['Lanzar sin pruebas.'], recomendacion: 'Primero la ventana.',
      respuestaAlMatiz: 'Primero la ventana del lunes. Después el piloto.',
    })];

    const o = await s.asistente.opinion('juan', '¿Cuál harías primero?', tarjeta.id);
    expect(o.veredicto).toBe('dudosa');
    const l = s.ia.llamadas.at(-1)!;
    expect(l).toMatchObject({ uso: 'opinion', personajeId: 'juan' });
    expect(l.mensaje).toContain('- Piloto con 20 clientes. (Mariana)');
    expect(l.mensaje).toContain('- Mariana: tope de 500 USD.');
    expect(l.mensaje).toContain('- Luisa: ¿Apruebas la ventana del lunes?');
    expect(l.mensaje).toContain('<matiz_de_johan>\n¿Cuál harías primero?\n</matiz_de_johan>');
    const guardada = s.almacen.decisiones.find((d) => d.id === tarjeta.id)!;
    expect(guardada.opinion).toEqual({ personajeId: 'juan', fecha: AHORA, opinion: o, matiz: '¿Cuál harías primero?' });
    expect(s.publicador.ultimo('decision.actualizada')!.decision.opinion!.opinion).toEqual(o);
    expect(s.almacen.memorias.at(-1)).toMatchObject({ coordinadorId: 'juan', tipo: 'opinion' });
    expect(s.almacen.memorias.at(-1)!.contenido).toContain('Propuestas de la junta «Piloto»');
  });

  it('sin matiz también; una tarjeta que no existe da error', async () => {
    const s = montar();
    s.procesar({ tipo: 'pr', pr: prRemoto() });
    const d = s.almacen.decisiones[0];
    s.ia.respuestas = [JSON.stringify({ veredicto: 'buena', razones: ['r'], riesgos: ['x'], recomendacion: 'y' })];
    await s.asistente.opinion('luisa', undefined, d.id);
    expect(s.ia.llamadas.at(-1)!.mensaje).toContain('PR #7 en johan/prueba');
    await expect(s.asistente.opinion('luisa', undefined, 'd-no-existe')).rejects.toThrow('no existe');
  });
});

describe('decisiones reservadas a Johan en la junta', () => {
  it('«Arrancamos el piloto con el presupuesto que yo apruebe»: la pregunta del monto no se vuelve supuesto ni se descarta', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana', 'luisa', 'brayan'], 'Piloto');
    s.ia.respuestas = [
      'Va.\nPREGUNTA PARA JOHAN: ¿Usamos tarjetas reales en el piloto?',
      'Ok.\nPREGUNTA PARA JOHAN: ¿Aprobamos la ventana del lunes?',
      'Sin el monto no puedo planear las pruebas.\nPREGUNTA PARA JOHAN: ¿Cuál es el presupuesto máximo que apruebas para el piloto?',
    ];
    const final = await s.asistente.mensajeJunta(j.id, 'Arrancamos el piloto con el presupuesto que yo apruebe', undefined, { aclaraciones: false });
    // Brayan ve 2 abiertas, pero también la excepción: lo reservado se pregunta, no se supone.
    const brayan = s.ia.llamadas.find((l) => l.personajeId === 'brayan')!.mensaje;
    expect(brayan).toContain('Arrancamos el piloto con el presupuesto que yo apruebe');
    expect(brayan).toContain('Ya hay 2 preguntas abiertas');
    expect(brayan).toContain('nunca se supone');
    const pregunta = preguntasDeJunta(final.mensajes).find((q) => q.autorId === 'brayan')!;
    expect(pregunta).toMatchObject({ estado: 'abierta', reservada: true, texto: '¿Cuál es el presupuesto máximo que apruebas para el piloto?' });
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    const tarjeta = s.almacen.decisiones.find((d) => d.tipo === 'propuesta')!;
    expect(tarjeta.preguntas!.map((q) => q.autorId)).toContain('brayan');
    expect(tarjeta.supuestos ?? []).toEqual([]);
  });
});

describe('opinión formal breve', () => {
  const OPINION = { veredicto: 'dudosa', razones: ['Falta la ventana.'], riesgos: ['Lanzar sin pruebas.'], recomendacion: 'Primero la ventana.' };

  it('con matiz pide "respuestaAlMatiz"; si no llega, el reintento la pide', async () => {
    const s = montar();
    s.procesar({ tipo: 'pr', pr: prRemoto() });
    const d = s.almacen.decisiones[0];
    s.ia.respuestas = [JSON.stringify(OPINION), JSON.stringify({ ...OPINION, respuestaAlMatiz: 'Primero revisaría el CI. Luego fusionaría.' })];
    const o = await s.asistente.opinion('luisa', '¿Qué harías primero?', d.id);
    expect(s.ia.llamadas.at(-2)!.mensaje).toContain('"respuestaAlMatiz"');
    expect(s.ia.llamadas.at(-1)!.mensaje).toContain('respuestaAlMatiz');
    expect(o.respuestaAlMatiz).toBe('Primero revisaría el CI. Luego fusionaría.');
  });

  it('si viene larga o con marcas de chat, el reintento la pide más corta y sin marcas', async () => {
    const s = montar();
    s.ia.respuestas = [
      JSON.stringify({ ...OPINION, razones: ['a.', 'b.', 'c.', 'd.'], recomendacion: 'PROPUESTA: hacerlo ya.' }),
      JSON.stringify({ ...OPINION, supuestos: ['20 clientes en el piloto.'] }),
    ];
    const o = await s.asistente.opinion('mariana', 'Subir el precio del plan Pro.');
    const reintento = s.ia.llamadas.at(-1)!.mensaje;
    expect(reintento).toContain('más corta');
    expect(reintento).toContain('sin las marcas');
    expect(o).toEqual({ ...OPINION, supuestos: ['20 clientes en el piloto.'] });
  });
});

describe('corregir un supuesto desde la tarjeta de una junta terminada', () => {
  async function tarjetaConSupuesto(s: ReturnType<typeof montar>) {
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Piloto');
    s.ia.respuestas = ['Va.\nSUPUESTO: piloto con 20 clientes.\nPROPUESTA: Lanzar el piloto con 20 clientes.', 'Ok.\nPROPUESTA: Ventana el lunes.'];
    await s.asistente.mensajeJunta(j.id, '¿Hacemos un piloto?', undefined, { aclaraciones: false });
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    s.ia.llamadas = [];
    s.publicador.mensajes = [];
    return { j, tarjeta: s.almacen.decisiones.find((d) => d.tipo === 'propuesta')! };
  }

  it('la corrección queda en la tarjeta (tachado con el valor de Johan) y en la memoria, sin IA y sin tarjetas nuevas', async () => {
    const s = montar();
    const { j, tarjeta } = await tarjetaConSupuesto(s);
    const decisiones = s.almacen.decisiones.length;
    const d = s.asistente.corregirSupuesto(tarjeta.id, 0, 'piloto con 5 clientes');
    expect(d.supuestos![0]).toMatchObject({ autorId: 'mariana', texto: 'piloto con 20 clientes.', correccion: { texto: 'piloto con 5 clientes', fecha: AHORA } });
    expect(s.almacen.decisiones).toHaveLength(decisiones);
    expect(s.almacen.decisiones.find((x) => x.id === tarjeta.id)!.supuestos![0].correccion!.texto).toBe('piloto con 5 clientes');
    expect(s.ia.llamadas).toEqual([]);
    expect(s.publicador.ultimo('decision.actualizada')!.decision.id).toBe(tarjeta.id);
    // En la memoria de quien hizo el supuesto y en la de la junta.
    const memoria = s.almacen.memorias.find((m) => m.coordinadorId === 'mariana' && m.contenido.includes('piloto con 5 clientes'))!;
    expect(memoria).toMatchObject({ tipo: 'hecho', origenId: j.id });
    expect(memoria.contenido).toContain('piloto con 20 clientes');
    expect(s.almacen.leerJunta(j.id)!.correcciones).toEqual([{ autorId: 'mariana', supuesto: 'piloto con 20 clientes.', correccion: 'piloto con 5 clientes', fecha: AHORA }]);
  });

  it('si la tarjeta tenía una opinión, queda marcada como anterior a la corrección', async () => {
    const s = montar();
    const { tarjeta } = await tarjetaConSupuesto(s);
    s.ia.respuestas = [JSON.stringify({ veredicto: 'buena', razones: ['r.'], riesgos: ['x.'], recomendacion: 'y.' })];
    await s.asistente.opinion('juan', undefined, tarjeta.id);
    const d = s.asistente.corregirSupuesto(tarjeta.id, 0, 'piloto con 5 clientes');
    expect(d.opinion!.anteriorACorreccion).toBe(true);
  });

  it('"Pedir que revise": la propuesta de quien hizo el supuesto se actualiza en la misma tarjeta, sin crear otra', async () => {
    const s = montar();
    const { tarjeta } = await tarjetaConSupuesto(s);
    await expect(s.asistente.revisarConCorreccion(tarjeta.id, 0)).rejects.toThrow('Corrige primero');
    s.asistente.corregirSupuesto(tarjeta.id, 0, 'piloto con 5 clientes');
    const item = tarjeta.items!.find((i) => i.autores.includes('mariana'))!;
    s.ia.respuestas = [JSON.stringify({ propuestas: [{ id: item.id, texto: 'Lanzar el piloto con 5 clientes.' }, { id: 'inventada', texto: 'x' }] })];
    const decisiones = s.almacen.decisiones.length;
    const d = await s.asistente.revisarConCorreccion(tarjeta.id, 0);
    expect(s.ia.llamadas).toHaveLength(1);
    expect(s.ia.llamadas[0]).toMatchObject({ personajeId: 'mariana', uso: 'junta' });
    expect(s.ia.llamadas[0].mensaje).toContain('piloto con 5 clientes');
    expect(s.ia.llamadas[0].mensaje).toContain('Lanzar el piloto con 20 clientes.');
    const actualizado = d.items!.find((i) => i.id === item.id)!;
    expect(actualizado).toMatchObject({ texto: 'Lanzar el piloto con 5 clientes.', textoAnterior: 'Lanzar el piloto con 20 clientes.', actualizada: true });
    expect(d.items!.find((i) => i.id !== item.id)!.actualizada).toBeUndefined();
    expect(s.almacen.decisiones).toHaveLength(decisiones);
  });

  it('errores: un supuesto que no existe, un texto vacío', async () => {
    const s = montar();
    const { tarjeta } = await tarjetaConSupuesto(s);
    expect(() => s.asistente.corregirSupuesto(tarjeta.id, 5, 'x')).toThrow('no existe');
    expect(() => s.asistente.corregirSupuesto(tarjeta.id, 0, '  ')).toThrow('Escribe');
    expect(() => s.asistente.corregirSupuesto('d-no', 0, 'x')).toThrow('no existe');
  });
});

describe('historial de la junta con tope', () => {
  it('con respuestas largas, el turno respeta junta.historialMaxTokens; la revisión de aclaraciones sigue con las respuestas completas', async () => {
    const s = montar();
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Piloto');
    const larga = (quien: string) => Array.from({ length: 80 }, (_, i) => `${quien} frase ${i + 1} sobre el piloto.`).join(' ');
    s.ia.respuestas = [larga('Mariana'), larga('Luisa'), 'no es JSON', 'no es JSON'];
    await s.asistente.mensajeJunta(j.id, 'Primera ronda.', undefined, { aclaraciones: true });
    const revision = s.ia.llamadas.find((l) => l.modelo.esfuerzo === 'low')!;
    expect(revision.mensaje).toContain('Luisa frase 80 sobre el piloto.');                // completa, para poder citar
    s.ia.llamadas = [];
    s.ia.respuestas = [larga('Mariana'), larga('Luisa')];
    await s.asistente.mensajeJunta(j.id, 'Segunda ronda.', undefined, { aclaraciones: false });
    for (const l of s.ia.llamadas) {
      const historial = /<mensajes>\n([\s\S]*?)\n<\/mensajes>/.exec(l.mensaje)![1];
      expect(estimarTokens(historial)).toBeLessThanOrEqual(MODELOS.usos.junta.historialMaxTokens);
      expect(historial).toContain('Johan: Segunda ronda.');
    }
  });
});

describe('"Pedir que revise": los cuatro casos', () => {
  async function tarjeta(s: ReturnType<typeof montar>, propuesta: string) {
    const j = s.asistente.convocar(['mariana', 'luisa'], 'Facturación');
    s.ia.respuestas = [`Va.\nSUPUESTO: dos clientes de prueba.\nPROPUESTA: ${propuesta}`, 'Ok.\nSUPUESTO: sin cambios en el token.'];
    await s.asistente.mensajeJunta(j.id, '¿Cómo lo hacemos?', undefined, { aclaraciones: false });
    s.ia.respuestas = ['no es JSON', 'tampoco'];
    await s.asistente.terminarJunta(j.id).resumen;
    const d = s.almacen.decisiones.find((x) => x.tipo === 'propuesta')!;
    s.asistente.corregirSupuesto(d.id, 0, 'Debe permitir levantar 5 clientes de pruebas');
    s.ia.llamadas = [];
    return { d, item: d.items![0] };
  }
  const SAMUEL = 'Incluir en la spec como criterios obligatorios y de aceptación: aislamiento por cliente tomado del token y verificado con pruebas entre dos clientes (listado y descarga de PDF y XML), límite de peticiones por cliente, descargas servidas solo por el backend, secreto del proveedor de solo lectura fuera del código y descarte de proveedores sin filtro por cliente. La activación queda condicionada al veredicto aprobado de seguridad, y el sandbox de la investigación usa solo datos ficticios.';

  it('reproduce el error: una propuesta larga revisada (más de 400 caracteres) ahora es válida', async () => {
    const s = montar();
    const { d, item } = await tarjeta(s, SAMUEL);
    expect(SAMUEL.length).toBeGreaterThan(400);
    const revisada = SAMUEL.replace('entre dos clientes', 'entre cinco clientes');
    s.ia.respuestas = [JSON.stringify({ propuestas: [{ id: item.id, cambia: true, texto: revisada }] })];
    const r = await s.asistente.revisarConCorreccion(d.id, 0);
    expect(r.items![0]).toMatchObject({ texto: revisada, actualizada: true, textoAnterior: SAMUEL });
    expect(s.ia.llamadas).toHaveLength(1);
    expect(s.ia.llamadas[0].mensaje).toContain('con todas sus condiciones');
  });

  it('si concluye que no cambia, es válido: "Sin cambios" con su motivo, sin tocar el texto', async () => {
    const s = montar();
    const { d, item } = await tarjeta(s, 'Lanzar el piloto.');
    s.ia.respuestas = [JSON.stringify({ propuestas: [{ id: item.id, cambia: false, motivo: 'El número de clientes de prueba no cambia los criterios de aceptación.' }] })];
    const r = await s.asistente.revisarConCorreccion(d.id, 0);
    expect(r.items![0]).toMatchObject({ texto: 'Lanzar el piloto.', sinCambios: 'El número de clientes de prueba no cambia los criterios de aceptación.' });
    expect(r.items![0].actualizada).toBeUndefined();
  });

  it('el resultado queda en el supuesto (para mostrarlo junto al botón) y se borra si Johan vuelve a corregir', async () => {
    const s = montar();
    const { d, item } = await tarjeta(s, 'Lanzar el piloto con dos clientes.');
    s.ia.respuestas = [JSON.stringify({ propuestas: [{ id: item.id, cambia: true, texto: 'Lanzar el piloto con cinco clientes.' }] })];
    const r = await s.asistente.revisarConCorreccion(d.id, 0);
    expect(r.supuestos![0].revision).toEqual({ correccionFecha: AHORA, fecha: AHORA, resultados: [{ itemId: item.id, cambio: true }] });
    s.ia.respuestas = [JSON.stringify({ propuestas: [{ id: item.id, cambia: false, motivo: 'Cinco clientes ya estaba cubierto.' }] })];
    const otra = await s.asistente.revisarConCorreccion(d.id, 0);
    expect(otra.supuestos![0].revision!.resultados).toEqual([{ itemId: item.id, cambio: false, motivo: 'Cinco clientes ya estaba cubierto.' }]);
    const corregida = s.asistente.corregirSupuesto(d.id, 0, 'Debe permitir levantar 8 clientes de pruebas');
    expect(corregida.supuestos![0].revision).toBeUndefined();
  });

  it('si cambia, se actualiza en la misma tarjeta, marcada "Actualizada"', async () => {
    const s = montar();
    const { d, item } = await tarjeta(s, 'Lanzar el piloto con dos clientes.');
    const antes = s.almacen.decisiones.length;
    s.ia.respuestas = [JSON.stringify({ propuestas: [{ id: item.id, cambia: true, texto: 'Lanzar el piloto con cinco clientes.' }] })];
    const r = await s.asistente.revisarConCorreccion(d.id, 0);
    expect(r.items![0]).toMatchObject({ texto: 'Lanzar el piloto con cinco clientes.', actualizada: true });
    expect(s.almacen.decisiones).toHaveLength(antes);
  });

  it('si falla dos veces: mensaje claro para reintentar, y el consumo de los intentos queda en Uso del plan', async () => {
    const s = montar();
    const { d } = await tarjeta(s, 'Lanzar el piloto.');
    const consumoAntes = s.almacen.consumo.length;
    s.ia.respuestas = ['no es JSON', '{"propuestas": []}'];
    await expect(s.asistente.revisarConCorreccion(d.id, 0)).rejects.toThrow('Reintenta');
    expect(s.ia.llamadas).toHaveLength(2);
    expect(s.almacen.consumo.slice(consumoAntes).map((c) => [c.uso, c.personajeId])).toEqual([['junta', 'mariana'], ['junta', 'mariana']]);
  });

  it('sin propuestas pendientes de esa persona no hay nada que revisar (el botón no aparece)', async () => {
    const s = montar();
    const { d } = await tarjeta(s, 'Lanzar el piloto.');
    s.asistente.corregirSupuesto(d.id, 1, 'cambia el token');
    await expect(s.asistente.revisarConCorreccion(d.id, 1)).rejects.toThrow('no tiene propuestas pendientes');
    expect(s.ia.llamadas).toEqual([]);
  });
});

describe('uso del plan', () => {
  it('cada llamada suma su consumo (entrada + salida + escritura de caché) y se publica, con la lectura aparte', async () => {
    const s = montar();
    await s.asistente.conversar('mariana', 'Hola');
    expect(s.almacen.consumo).toEqual([{
      fecha: AHORA, uso: 'conversacion', personajeId: 'mariana', modelo: 'claude-sonnet-5-5', entrada: 1000, salida: 200, cacheEscritura: 100, cacheLectura: 3000,
    }]);
    const c = s.publicador.ultimo('consumo.actualizado')!.consumo;
    expect(c).toMatchObject({ usados: 1300, cacheLectura: 3000, porUso: { conversacion: 1300 }, porPersonaje: { mariana: 1300 } });
    expect(s.publicador.ultimo('metricas.actualizadas')!.metricas.usoPlanSemana).toBe(c.porcentaje);
  });

  it('con un tope bajo llega el aviso del 80 %; al 100 % quedan en pausa los carriles y el chat sigue', async () => {
    const s = montar({ alertas: { ...ALERTAS, usoPlanTopeSemanal: 1500 } });
    await s.asistente.conversar('mariana', 'Hola');                       // 1300 de 1500: 86,7 %
    s.revisar();
    expect(s.almacen.decisiones.find((d) => d.alerta?.clave === 'uso_plan')).toMatchObject({ prioridad: 'alta', estado: 'pendiente' });
    await s.asistente.conversar('mariana', '¿Sigues ahí?');               // pasa del 100 %
    expect(s.publicador.ultimo('consumo.actualizado')!.consumo.carrilesEnPausa).toBe(true);
    s.revisar();
    expect(s.almacen.decisiones.find((d) => d.alerta?.clave === 'uso_plan' && d.estado === 'pendiente')!.titulo).toContain('carriles en pausa');
    await expect(s.asistente.conversar('mariana', 'Otra más')).resolves.toBeTruthy();
  });
});

describe('token de Claude', () => {
  it('si Claude rechaza el token: alerta inmediata e insignia "Claude sin acceso", en vez de fallar en silencio', async () => {
    const s = montar();
    s.ia.respuestas = [new ErrorAccesoIA('Claude rechaza el token del plan (authentication_failed).')];
    await expect(s.asistente.conversar('mariana', 'Hola')).rejects.toThrow('Claude rechaza el token');
    expect(s.monitor.servidor()).toMatchObject({ claude: 'invalido' });
    expect(s.publicador.ultimo('servidor.estado')!.servidor).toMatchObject({ claude: 'invalido' });
    expect(s.almacen.decisiones.find((d) => d.alerta?.clave === 'token_claude_acceso')).toMatchObject({ prioridad: 'urgente', estado: 'pendiente' });
  });

  it('con ANTHROPIC_API_KEY en el entorno no usa la IA: alerta clara e insignia', async () => {
    const s = montar({ entorno: { apiKey: true } });
    expect(s.monitor.servidor()).toMatchObject({ claude: 'api_key' });
    await expect(s.asistente.conversar('mariana', 'Hola')).rejects.toThrow('ANTHROPIC_API_KEY');
    expect(s.ia.llamadas).toEqual([]);
    s.revisar();
    expect(s.almacen.decisiones.find((d) => d.alerta?.clave === 'token_claude_acceso')!.titulo).toContain('ANTHROPIC_API_KEY');
  });

  it('sin token no hay IA: el chat lo dice y no se llama a Claude', async () => {
    const s = montar({ ia: null });
    expect(s.monitor.servidor()).toMatchObject({ claude: 'sin_token' });
    await expect(s.asistente.conversar('mariana', 'Hola')).rejects.toThrow('CLAUDE_CODE_OAUTH_TOKEN');
  });

  it('vence un año después de CLAUDE_TOKEN_FECHA: aviso 30 días antes', () => {
    const s = montar({ entorno: { tokenFecha: '2025-11-05' } });
    expect(s.monitor.servidor()).toMatchObject({ tokenClaudeVence: '2026-11-05T00:00' });
    s.revisar();
    expect(s.almacen.decisiones.find((d) => d.alerta?.clave === 'token_claude_vence')!.titulo).toBe('El token del plan de Claude vence en 15 días');
  });

  it('verifica al arrancar solo si la última verificación tiene más de 12 horas (o cambió el token)', async () => {
    const almacen = new AlmacenMemoria();
    const s = montar({ almacen });
    expect(await s.monitor.alArrancar()).toBe(true);                     // nunca se había verificado
    expect(s.ia.llamadas).toEqual([expect.objectContaining({ uso: 'verificacion', modelo: MODELOS.usos.verificacion })]);
    expect(s.monitor.servidor()).toMatchObject({ claude: 'ok', claudeVerificado: AHORA });

    const reinicio = montar({ almacen, reloj: new RelojFijo('2026-10-20T21:59') });
    expect(await reinicio.monitor.alArrancar()).toBe(false);             // 11 h 59 min después: no gasta
    expect(reinicio.ia.llamadas).toEqual([]);
    expect(reinicio.monitor.servidor()).toMatchObject({ claude: 'ok', claudeVerificado: AHORA });

    const otroDia = montar({ almacen, reloj: new RelojFijo('2026-10-20T22:01') });
    expect(await otroDia.monitor.alArrancar()).toBe(true);

    const otroToken = montar({ almacen, reloj: new RelojFijo('2026-10-20T22:02') });
    otroToken.ia.huellaToken = 'c2';
    expect(await otroToken.monitor.alArrancar()).toBe(true);
  });

  it('"Verificar conexión" siempre llama; un token inválido queda guardado y no se vuelve a probar al reiniciar', async () => {
    const almacen = new AlmacenMemoria();
    const s = montar({ almacen });
    s.ia.respuestas = [new ErrorAccesoIA('rechazado')];
    expect(await s.monitor.verificar()).toMatchObject({ claude: 'invalido' });
    const reinicio = montar({ almacen, reloj: new RelojFijo('2026-10-20T11:00') });
    await reinicio.monitor.alArrancar();
    expect(reinicio.ia.llamadas).toEqual([]);
    expect(reinicio.monitor.servidor()).toMatchObject({ claude: 'invalido' });
    reinicio.revisar();
    expect(almacen.decisiones.find((d) => d.alerta?.clave === 'token_claude_acceso')).toBeTruthy();
  });
});
