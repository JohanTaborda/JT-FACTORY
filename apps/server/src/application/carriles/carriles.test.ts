import { describe, expect, it } from 'vitest';
import type { Carril, ConfigModelos } from '@jt/shared';
import { ALERTAS, ids } from '../../../test/datos';
import { AlmacenMemoria, AdjuntosFalsos, CopiasFalsas, IaFalsa, PublicadorMemoria, RelojFijo } from '../../../test/dobles';
import { crearMonitorGithub } from '../monitor-github';
import { crearMonitorClaude } from '../ia/monitor-claude';
import { crearDespacharDecision } from '../despachar-decision';
import { ErrorAccesoIA } from '../../ports/modelo-ia';
import { crearCarriles, ErrorCarriles } from './carriles';

const MODELOS = {
  usos: {
    verificacion: { modelo: 'claude-haiku-5-5', esfuerzo: 'low' },
    brief: { modelo: 'claude-sonnet-5-5', esfuerzo: 'high' },
  },
  presupuesto: { sistema: 1200, fabrica: 500, memorias: 400, maxMemorias: 8, historial: 600, maxMensajes: 6, respuesta: 700 },
} as unknown as ConfigModelos;

const paso = (id: string, areaId: Carril['pasos'][number]['areaId'], agenteId: string, herramientas: string[] = []) =>
  ({ id, areaId, agenteId, modelo: 'sonnet' as const, herramientas, requiereAprobacion: agenteId === 'johan', obligatorio: true });

const CARRILES: Carril[] = [
  { id: 'ajuste', nombre: 'Ajuste', topeSemanal: 5, maxOpcionales: 2, pasos: [
    paso('aj-brief', 'gerencia', 'juan', ['Read', 'Grep', 'Glob']), paso('aj-spec', 'producto', 'tiffanni', ['Read', 'Write']),
    paso('aj-impl', 'desarrollo', 'johnatan'), paso('aj-fusion', 'gerencia', 'johan'),
  ] },
  { id: 'nueva_funcion', nombre: 'Nueva función', topeSemanal: 3, maxOpcionales: 2, pasos: [
    paso('nf-brief', 'gerencia', 'juan', ['Read', 'Grep', 'Glob']), paso('nf-spec', 'producto', 'tiffanni'), paso('nf-fusion', 'gerencia', 'johan'),
  ] },
  { id: 'investigar', nombre: 'Investigar', topeSemanal: 5, maxOpcionales: 2, pasos: [
    paso('in-brief', 'gerencia', 'juan', ['Read', 'Grep', 'Glob']), paso('in-informe', 'revops', 'jimena', ['WebSearch']),
  ] },
];

const PERSONAJES = {
  juan: { id: 'juan', nombre: 'Juan', cargo: 'Asistente de Gerencia', areaId: 'gerencia' as const, perfil: '<trabajo>\nCargo: Asistente.\n</trabajo>\n<conversacion>\nTono: ordenado.\n</conversacion>' },
  tiffanni: { id: 'tiffanni', nombre: 'Tiffanni', cargo: 'Coordinadora de Producto y Diseño', areaId: 'producto' as const, perfil: '<trabajo>x</trabajo>' },
};

const brief = (cambios: Record<string, unknown> = {}) => JSON.stringify({
  carrilId: 'ajuste', areaId: 'producto', motivo: 'Es un cambio pequeño en una app existente.',
  ruta: [{ pasoId: 'aj-brief', origen: 'base' }], supuestos: ['Pasa en iPhone y Android.'], preguntas: [],
  prompt: '<brief id="p" carril="ajuste" area="producto">\n  <objetivo>Que el botón de pagar se vea en móviles.</objetivo>\n</brief>', ...cambios,
});

function montar(o: { almacen?: AlmacenMemoria; ia?: IaFalsa | null; copias?: CopiasFalsas | null; seguidos?: string[]; carriles?: Carril[]; adjuntos?: AdjuntosFalsos } = {}) {
  const almacen = o.almacen ?? new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo('2026-12-16T10:00');
  const ia = o.ia === undefined ? new IaFalsa() : o.ia;
  const copias = o.copias === undefined ? new CopiasFalsas() : o.copias;
  almacen.ajustes['github.seguidos'] = o.seguidos ?? ['JohanTaborda/tienda'];
  const deps = { almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids('x') };
  const github = crearMonitorGithub({ publicador, tieneToken: false });
  const monitor = crearMonitorClaude({ almacen, publicador, reloj, alertas: ALERTAS, ia, modelos: MODELOS, estado: github.estado, apiKey: false, tokenFecha: '2026-12-16' });
  const carriles = crearCarriles({
    ...deps, ia, monitor, copias, carriles: o.carriles ?? CARRILES, modelos: MODELOS, personajes: PERSONAJES,
    promptTrabajo: 'Trabajas en JT Factory. Eres {{nombre}}, {{cargo}}.', instruccionesBrief: '<tarea>Arma el brief.</tarea>',
    carpetaSinRepo: 'C:/fabrica/trabajo', adjuntos: o.adjuntos,
  });
  const despachar = crearDespacharDecision({ ...deps, acciones: carriles.acciones });
  return { almacen, publicador, reloj, ia: ia as IaFalsa, copias: copias as CopiasFalsas, carriles, despachar, monitor };
}

const pedido = { texto: 'El botón de pagar no se ve en móviles', modo: 'ajuste' as const, repo: 'JohanTaborda/tienda', revisar: false };

describe('pedirle algo a la oficina', () => {
  it('crea la petición y la corrida; Juan lee la copia del repositorio y arma el brief con Sonnet alto', async () => {
    const s = montar();
    s.ia.respuestas = [brief()];
    const { peticion, corrida } = s.carriles.recibir({ ...pedido, carrilId: 'ajuste' });
    // Responde con lo último guardado (ya en curso): la oficina no ve un estado viejo.
    expect(corrida).toMatchObject({ id: 'c-1', carrilId: 'ajuste', peticionId: peticion.id, repo: 'JohanTaborda/tienda', pasoActual: 0, estado: 'en_curso' });
    expect(peticion).toMatchObject({ texto: pedido.texto, modo: 'ajuste', carrilElegido: true, estado: 'recibida' });
    await s.carriles.esperar();

    expect(s.copias.preparadas).toEqual([{ repo: 'JohanTaborda/tienda', carpeta: expect.stringContaining('C:/corridas/tienda/c-1') }]);
    const l = s.ia.llamadas[0];
    expect(l).toMatchObject({ uso: 'brief', personajeId: 'juan', modelo: MODELOS.usos.brief });
    expect(l.herramientas).toEqual({ permitidas: ['Read', 'Grep', 'Glob'], carpeta: s.copias.preparadas[0].carpeta, maxTurnos: expect.any(Number) });
    expect(l.sistema).toContain('Eres Juan, Asistente de Gerencia.');
    expect(l.sistema).toContain('<trabajo>\nCargo: Asistente.\n</trabajo>');
    expect(l.sistema).not.toContain('Tono: ordenado.');
    expect(l.sistema).toContain('<tarea>Arma el brief.</tarea>');
    expect(l.mensaje).toContain('El botón de pagar no se ve en móviles');
    expect(l.mensaje).toContain('Johan eligió el carril Ajuste');

    const p = s.almacen.leerPeticion(peticion.id)!;
    expect(p.estado).toBe('en_curso');
    expect(p.brief).toMatchObject({ carrilId: 'ajuste', areaId: 'producto', estado: 'enviado', version: 1, supuestos: ['Pasa en iPhone y Android.'] });
    // Sin Docker, el paso siguiente (la spec de Tiffanni) espera en la cola sin ocupar lugar.
    const c = s.almacen.corridas[0];
    expect(c).toMatchObject({ estado: 'en_cola', pasoActual: 1, carpeta: s.copias.preparadas[0].carpeta, arranque: '2026-12-16T10:00' });
    expect(c.motivoEspera).toMatch(/Docker Desktop/);
    expect(c.tokens).toBe(1300);
    expect(s.almacen.consumo).toEqual([expect.objectContaining({ uso: 'brief', personajeId: 'juan' })]);
  });

  it('Juan teclea mientras arma el brief y después queda libre; la oficina se entera de cada cambio', async () => {
    const s = montar();
    s.ia.respuestas = [brief()];
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const juan = s.publicador.mensajes.filter((m) => (m.tipo === 'personaje.estado' || m.tipo === 'personaje.ahora') && m.id === 'juan');
    expect(juan[0]).toMatchObject({ tipo: 'personaje.estado', estado: 'trabajando' });
    expect(juan[1]).toMatchObject({ tipo: 'personaje.ahora', corridaId: 'c-1' });
    expect(juan.at(-2)).toMatchObject({ tipo: 'personaje.estado', estado: 'inactivo' });
    expect(juan.at(-1)).toMatchObject({ tipo: 'personaje.ahora', ahora: null, corridaId: null });
    expect(s.publicador.tipos()).toEqual(expect.arrayContaining(['peticion.actualizada', 'corrida.actualizada', 'metricas.actualizadas', 'notificacion']));
    expect(s.almacen.actividad.map((a) => a.texto)).toEqual(expect.arrayContaining([expect.stringMatching(/Juan armó el brief/)]));
  });

  it('sin carril elegido, Juan decide; la ruta y el área son las del carril que eligió', async () => {
    const s = montar();
    s.ia.respuestas = [brief({ carrilId: 'nueva_funcion', areaId: 'producto' })];
    const { peticion } = s.carriles.recibir({ ...pedido, texto: 'Un módulo de reportes' });
    await s.carriles.esperar();
    expect(s.ia.llamadas[0].mensaje).not.toContain('Johan eligió');
    const p = s.almacen.leerPeticion(peticion.id)!;
    expect(p.carrilId).toBe('nueva_funcion');
    expect(p.brief!.ruta.map((r) => r.pasoId)).toEqual(['nf-brief', 'nf-spec', 'nf-fusion']);
    expect(s.almacen.corridas[0].carrilId).toBe('nueva_funcion');
  });

  it('sin repositorio, Juan trabaja en una carpeta vacía y no se clona nada', async () => {
    const s = montar();
    s.ia.respuestas = [brief({ carrilId: 'investigar', areaId: 'revops' })];
    s.carriles.recibir({ texto: 'Qué hace la competencia con IA', modo: 'nuevo', carrilId: 'investigar', revisar: false });
    await s.carriles.esperar();
    expect(s.copias.preparadas).toEqual([]);
    expect(s.ia.llamadas[0].herramientas?.carpeta).toBe('C:/fabrica/trabajo');
  });

  it('rechaza un repositorio que la fábrica no sigue, y "ajustar" sin repositorio', () => {
    const s = montar();
    expect(() => s.carriles.recibir({ ...pedido, repo: 'JohanTaborda/otro' })).toThrow(ErrorCarriles);
    expect(() => s.carriles.recibir({ ...pedido, repo: 'JohanTaborda/otro' })).toThrow(/no está en el seguimiento/);
    expect(() => s.carriles.recibir({ ...pedido, repo: undefined })).toThrow(/Elige el repositorio/);
    expect(s.almacen.peticiones).toEqual([]);
  });

  it('sin CORRIDAS_DIR no acepta pedidos con repositorio', () => {
    const s = montar({ copias: null });
    expect(() => s.carriles.recibir(pedido)).toThrow(/CORRIDAS_DIR/);
  });
});

describe('las preguntas de Juan', () => {
  it('con preguntas, la corrida espera a Johan y llega la tarjeta; al responder, el brief sube de versión y sale', async () => {
    const s = montar();
    s.ia.respuestas = [brief({ preguntas: ['¿En qué navegador pasa?', '¿Desde cuándo?'] })];
    const { peticion } = s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(s.almacen.corridas[0].estado).toBe('esperando_aprobacion');
    const d = s.almacen.decisiones[0];
    expect(d).toMatchObject({ tipo: 'preguntas_brief', corridaId: 'c-1', estado: 'pendiente', areaOrigenId: 'gerencia' });
    expect(d.titulo).toBe('Juan tiene 2 preguntas sobre «El botón de pagar no se ve en móviles»');
    expect(d.opciones.map((o) => o.accion)).toEqual(['responder_brief', 'seguir_con_supuestos', 'cancelar_corrida']);

    s.carriles.accionBrief(peticion.id, { accion: 'responder', respuestas: ['Chrome en Android', 'Desde ayer'] });
    const p = s.almacen.leerPeticion(peticion.id)!;
    expect(p.brief).toMatchObject({ estado: 'enviado', version: 2, respuestas: ['Chrome en Android', 'Desde ayer'] });
    expect(s.almacen.decisiones[0]).toMatchObject({ estado: 'resuelta', eleccion: 'responder' });
    expect(s.almacen.corridas[0]).toMatchObject({ estado: 'en_cola', pasoActual: 1 });
  });

  it('"Seguir con supuestos" desde la tarjeta de la bandeja envía el brief como está', async () => {
    const s = montar();
    s.ia.respuestas = [brief({ preguntas: ['¿En qué navegador pasa?'] })];
    const { peticion } = s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const d = s.almacen.decisiones[0];
    expect(await s.despachar(d.id, 'supuestos')).toEqual({ ok: true });
    expect(s.almacen.leerPeticion(peticion.id)!.brief).toMatchObject({ estado: 'enviado', version: 1 });
    expect(s.almacen.decisiones[0]).toMatchObject({ estado: 'resuelta', eleccion: 'supuestos' });
    expect(s.almacen.corridas[0].pasoActual).toBe(1);
  });

  it('"Cancelar corrida" desde la tarjeta del brief descarta la petición sin seguir', async () => {
    const s = montar();
    s.ia.respuestas = [brief({ preguntas: ['¿Es el repositorio correcto?'] })];
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const d = s.almacen.decisiones[0];
    expect(d.opciones.map((o) => o.accion)).toEqual(['responder_brief', 'seguir_con_supuestos', 'cancelar_corrida']);
    expect(await s.despachar(d.id, 'cancelar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(s.almacen.corridas[0]).toMatchObject({ estado: 'cancelada' });
    expect(s.almacen.decisiones[0]).toMatchObject({ estado: 'resuelta', eleccion: 'cancelar' });
  });

  it('"Revisar brief antes de enviar": espera la revisión y sale con el prompt que editó Johan', async () => {
    const s = montar();
    s.ia.respuestas = [brief()];
    const { peticion } = s.carriles.recibir({ ...pedido, revisar: true });
    await s.carriles.esperar();
    expect(s.almacen.leerPeticion(peticion.id)!.brief!.estado).toBe('en_revision');
    expect(s.almacen.decisiones[0].titulo).toBe('Revisa el brief de Juan: «El botón de pagar no se ve en móviles»');
    expect(s.almacen.decisiones[0].opciones.map((o) => o.accion)).toEqual(['responder_brief', 'cancelar_corrida']);
    s.carriles.accionBrief(peticion.id, { accion: 'enviar', prompt: '<brief>editado por Johan</brief>' });
    expect(s.almacen.leerPeticion(peticion.id)!.brief).toMatchObject({ estado: 'enviado', version: 2, prompt: '<brief>editado por Johan</brief>' });
  });

  it('al enviar el brief, Johan suma o quita pasos opcionales y la fábrica aplica las reglas', async () => {
    const opcional = (id: string, agenteId: string, areaId: Carril['pasos'][number]['areaId']) =>
      ({ ...paso(id, areaId, agenteId), obligatorio: false, clase: 'tecnico' as const, cuando: 'Sumar cuando… (técnico)' });
    const carriles = CARRILES.map((c) => (c.id !== 'ajuste' ? c : {
      ...c, pasosOpcionales: true,
      pasos: [c.pasos[0], c.pasos[1], opcional('aj-diseno', 'carolina', 'producto'), c.pasos[2], opcional('aj-seguridad', 'samuel', 'devsecops'), c.pasos[3]],
    }));
    const s = montar({ carriles });
    s.ia.respuestas = [brief({ ruta: [{ pasoId: 'aj-diseno', origen: 'agregado', motivo: 'Cambia una pantalla.' }] })];
    const { peticion } = s.carriles.recibir({ ...pedido, revisar: true });
    await s.carriles.esperar();
    const deJuan = s.almacen.leerPeticion(peticion.id)!.brief!;
    expect(deJuan.ruta.map((r) => r.pasoId)).toEqual(['aj-brief', 'aj-spec', 'aj-diseno', 'aj-impl', 'aj-fusion']);
    s.carriles.accionBrief(peticion.id, { accion: 'enviar', prompt: deJuan.prompt, opcionales: ['aj-seguridad'] });
    const enviado = s.almacen.leerPeticion(peticion.id)!.brief!;
    expect(enviado.ruta).toEqual([
      { pasoId: 'aj-brief', origen: 'base' }, { pasoId: 'aj-spec', origen: 'base' }, { pasoId: 'aj-impl', origen: 'base' },
      { pasoId: 'aj-seguridad', origen: 'agregado', motivo: 'Lo sumó Johan.' }, { pasoId: 'aj-fusion', origen: 'base' },
    ]);
    expect(enviado.version).toBe(2);
  });

  it('una petición que ya salió no acepta otra respuesta', async () => {
    const s = montar();
    s.ia.respuestas = [brief()];
    const { peticion } = s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(() => s.carriles.accionBrief(peticion.id, { accion: 'supuestos' })).toThrow(/ya salió/);
    expect(() => s.carriles.accionBrief('no-existe', { accion: 'supuestos' })).toThrow(/no existe/);
  });
});

describe('cuando algo falla', () => {
  it('si Juan no responde con el JSON, se le pide otra vez; si vuelve a fallar, la corrida reintenta y al final falla', async () => {
    const s = montar();
    s.ia.porDefecto = 'No sé qué hacer.';
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    // 3 intentos (reintentosMax), cada uno con su segunda oportunidad de formato.
    expect(s.ia.llamadas).toHaveLength(6);
    expect(s.ia.llamadas[1].mensaje).toMatch(/no cumplía el formato/);
    const c = s.almacen.corridas[0];
    expect(c).toMatchObject({ estado: 'fallida', intentosPaso: 3, fin: '2026-12-16T10:00' });
    expect(c.error).toMatch(/formato/);
    expect(s.almacen.actividad[0]).toMatchObject({ etiqueta: 'IMPORTANTE', texto: expect.stringMatching(/Corrida #1 fallida/) });
  });

  it('si no se puede clonar, Juan arma el brief solo con la petición y lo declara', async () => {
    const s = montar();
    s.copias.falla = new Error('No se pudo clonar JohanTaborda/tienda: red caída');
    s.ia.respuestas = [brief()];
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(s.ia.llamadas[0].mensaje).toMatch(/No se pudo clonar/);
    expect(s.ia.llamadas[0].herramientas?.carpeta).toBe('C:/fabrica/trabajo');
    expect(s.almacen.corridas[0].pasoActual).toBe(1);
  });

  it('sin IA, la corrida espera en la cola con el motivo y no se llama a Claude', async () => {
    const s = montar({ ia: null });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(s.almacen.corridas[0]).toMatchObject({ estado: 'en_cola', pasoActual: 0 });
    expect(s.almacen.corridas[0].motivoEspera).toMatch(/CLAUDE_CODE_OAUTH_TOKEN/);
  });

  it('si Claude rechaza el token, la corrida espera en la cola sin gastar intentos ni reintentar en bucle', async () => {
    const s = montar();
    s.ia.respuestas = [new ErrorAccesoIA('Claude rechaza el token del plan (401).')];
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(s.ia.llamadas).toHaveLength(1);
    expect(s.almacen.corridas[0]).toMatchObject({ estado: 'en_cola', pasoActual: 0, intentosPaso: 0 });
    expect(s.almacen.corridas[0].motivoEspera).toMatch(/token/);
    // Cuando el token vuelve a funcionar (por ejemplo, Verificar conexión), la cola la retoma.
    s.monitor.marcarOk();
    s.ia.respuestas = [brief()];
    s.carriles.bombear();
    await s.carriles.esperar();
    expect(s.almacen.corridas[0].pasoActual).toBe(1);
  });

  it('al reiniciar la fábrica, lo que estaba en curso vuelve a la cola y se retoma', async () => {
    const almacen = new AlmacenMemoria();
    almacen.corridas = [{ id: 'c-4', carrilId: 'ajuste', peticionId: 'p-1', repo: 'JohanTaborda/tienda', pasoActual: 0, intentosPaso: 0, estado: 'en_curso', tokens: 0, inicio: '2026-12-16T09:00', arranque: '2026-12-16T09:00' }];
    almacen.peticiones = [{ id: 'p-1', texto: 'Arreglar el pago', modo: 'ajuste', archivos: [], repo: 'JohanTaborda/tienda', carrilId: 'ajuste', areaDestinoId: 'producto', estado: 'recibida', fecha: '2026-12-16T09:00' }];
    const s = montar({ almacen });
    s.ia.respuestas = [brief()];
    s.carriles.retomar();
    await s.carriles.esperar();
    expect(s.ia.llamadas).toHaveLength(1);
    expect(s.almacen.corridas[0]).toMatchObject({ id: 'c-4', pasoActual: 1, arranque: '2026-12-16T09:00' });
  });
});

describe('adjuntos de la petición', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  const MB = 1024 * 1024;

  it('se suben antes del pedido: se validan por su contenido y se guardan con un nombre seguro', async () => {
    const adjuntos = new AdjuntosFalsos();
    const s = montar({ adjuntos });
    expect(await s.carriles.subirAdjunto('Captura (1).png', PNG)).toEqual({ id: 'a-0000000000000001', nombre: 'Captura-1.png', tipo: 'image/png', tamano: PNG.length });
    await expect(s.carriles.subirAdjunto('programa.exe', new Uint8Array([0x4d, 0x5a]))).rejects.toMatchObject({ status: 415, message: expect.stringContaining('no se puede adjuntar') });
    const grande = new Uint8Array(11 * MB); grande.set(PNG);
    await expect(s.carriles.subirAdjunto('grande.png', grande)).rejects.toMatchObject({ status: 413, message: expect.stringContaining('10 MB') });
    expect(adjuntos.guardados.size).toBe(1);
  });

  it('sin la carpeta de adjuntos, la fábrica no los acepta', async () => {
    const s = montar();
    await expect(s.carriles.subirAdjunto('a.png', PNG)).rejects.toMatchObject({ status: 503 });
  });

  it('el pedido los junta con nombres sin repetir y rechaza ids que ya no están o que pasan de 25 MB', async () => {
    const adjuntos = new AdjuntosFalsos();
    const s = montar({ adjuntos });
    const a = await s.carriles.subirAdjunto('a.png', PNG);
    const b = await s.carriles.subirAdjunto('a.png', PNG);
    expect((await s.carriles.adjuntosDelPedido([a.id, b.id, a.id])).map((x) => x.nombre)).toEqual(['a.png', 'a-2.png']);
    await expect(s.carriles.adjuntosDelPedido(['a-9999999999999999'])).rejects.toMatchObject({ status: 400, message: expect.stringContaining('vuelve a adjuntarlo') });
    for (const id of ['a-1', 'a-2', 'a-3']) adjuntos.guardados.set(id, { adjunto: { id, nombre: `${id}.pdf`, tipo: 'application/pdf', tamano: 9 * MB }, datos: PNG });
    await expect(s.carriles.adjuntosDelPedido(['a-1', 'a-2', 'a-3'])).rejects.toMatchObject({ status: 413, message: expect.stringContaining('25 MB') });
  });

  it('se copian a la copia de la corrida y Juan los lee; los pasos siguientes también los ven', async () => {
    const adjuntos = new AdjuntosFalsos();
    const s = montar({ adjuntos });
    s.ia.respuestas = [brief()];
    const subido = await s.carriles.subirAdjunto('captura.png', PNG);
    const archivos = await s.carriles.adjuntosDelPedido([subido.id]);
    const { peticion } = s.carriles.recibir({ ...pedido, carrilId: 'ajuste', archivos });
    await s.carriles.esperar();
    expect(s.almacen.leerPeticion(peticion.id)!.archivos).toEqual([{ id: subido.id, nombre: 'captura.png', tipo: 'image/png', tamano: PNG.length }]);
    expect(adjuntos.copias).toEqual([{ nombres: ['captura.png'], carpeta: s.copias.preparadas[0].carpeta }]);
    expect(s.ia.llamadas[0].mensaje).toContain('<adjuntos>\n- .fabrica/adjuntos/captura.png (imagen, 11 B)');
    expect(s.ia.llamadas[0].mensaje).not.toContain('Sin adjuntos.');
  });

  it('si no se pueden copiar, Juan lo sabe y la corrida sigue', async () => {
    const adjuntos = new AdjuntosFalsos();
    adjuntos.fallaCopia = new Error('Disco lleno');
    const s = montar({ adjuntos });
    s.ia.respuestas = [brief()];
    const archivos = await s.carriles.adjuntosDelPedido([(await s.carriles.subirAdjunto('captura.png', PNG)).id]);
    s.carriles.recibir({ ...pedido, carrilId: 'ajuste', archivos });
    await s.carriles.esperar();
    expect(s.ia.llamadas[0].mensaje).toMatch(/captura\.png.*no se pudieron copiar/s);
    expect(s.almacen.corridas[0].pasoActual).toBe(1);
  });

  it('se borran al limpiar la corrida', async () => {
    const adjuntos = new AdjuntosFalsos();
    const s = montar({ adjuntos });
    s.ia.respuestas = [brief({ preguntas: ['¿Es el repositorio correcto?'] })];
    const archivos = await s.carriles.adjuntosDelPedido([(await s.carriles.subirAdjunto('captura.png', PNG)).id]);
    s.carriles.recibir({ ...pedido, archivos });
    await s.carriles.esperar();
    expect(await s.despachar(s.almacen.decisiones[0].id, 'cancelar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(adjuntos.borrados).toEqual(['a-0000000000000001']);
  });

  it('al arrancar, borra los adjuntos viejos que ninguna corrida abierta usa', () => {
    const adjuntos = new AdjuntosFalsos();
    const almacen = new AlmacenMemoria();
    const adj = (id: string) => ({ id, nombre: `${id}.png`, tipo: 'image/png', tamano: 1 });
    almacen.corridas = [
      { id: 'c-1', carrilId: 'ajuste', peticionId: 'p-1', pasoActual: 2, intentosPaso: 0, estado: 'esperando_aprobacion', tokens: 0, inicio: 'x' },
      { id: 'c-2', carrilId: 'ajuste', peticionId: 'p-2', pasoActual: 2, intentosPaso: 0, estado: 'terminada', tokens: 0, inicio: 'x', limpia: true },
    ];
    almacen.peticiones = [
      { id: 'p-1', texto: 'a', modo: 'ajuste', archivos: [adj('a-1')], carrilId: 'ajuste', areaDestinoId: 'producto', estado: 'en_curso', fecha: 'x' },
      { id: 'p-2', texto: 'b', modo: 'ajuste', archivos: [adj('a-2')], carrilId: 'ajuste', areaDestinoId: 'producto', estado: 'terminada', fecha: 'x' },
    ];
    const s = montar({ almacen, adjuntos });
    s.carriles.retomar();
    expect(adjuntos.huerfanos).toEqual([{ conservar: ['a-1'], edadMs: 24 * 60 * 60 * 1000 }]);
  });
});

describe('lo que ve la oficina', () => {
  it('los repositorios para elegir son los que sigue la fábrica', () => {
    expect(montar({ seguidos: ['JohanTaborda/tienda', 'JohanTaborda/blog'] }).carriles.repos()).toEqual(['JohanTaborda/tienda', 'JohanTaborda/blog']);
  });

  it('lo que hace cada persona ahora sale de las corridas en curso', async () => {
    const s = montar();
    let soltar!: () => void;
    s.ia.respuestas = [() => brief()];
    const original = s.ia.responder.bind(s.ia);
    s.ia.responder = async (l, f) => { await new Promise<void>((r) => { soltar = r; }); return original(l, f); };
    s.carriles.recibir(pedido);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.carriles.ahora()).toEqual({ juan: 'Arma el brief de «El botón de pagar no se ve en móviles»' });
    soltar();
    await s.carriles.esperar();
    expect(s.carriles.ahora()).toEqual({});
  });
});
