import { describe, expect, it } from 'vitest';
import type { Carril, ConfigModelos, PullRequest } from '@jt/shared';
import { ALERTAS, ids } from '../../../test/datos';
import { AlmacenMemoria, ContenedorFalso, CopiasFalsas, IaFalsa, PrsFalsos, PublicadorMemoria, RelojFijo } from '../../../test/dobles';
import { crearMonitorGithub } from '../monitor-github';
import { crearMonitorClaude } from '../ia/monitor-claude';
import { crearDespacharDecision } from '../despachar-decision';
import { HERRAMIENTA_EJECUTAR, type LlamadaIA } from '../../ports/modelo-ia';
import type { PrRemoto } from '../../domain/office/engine';
import { crearCarriles, ESPERA_FUSION } from './carriles';
import { esArchivoDePrueba, tituloDePr } from './trabajo';

const uso = (modelo: string, esfuerzo: 'low' | 'medium' | 'high') => ({ modelo, esfuerzo });
const MODELOS = {
  usos: {
    verificacion: uso('claude-haiku-5-5', 'low'), brief: uso('claude-sonnet-5-5', 'high'), spec: uso('claude-sonnet-5-5', 'medium'),
    implementacion: uso('claude-sonnet-5-5', 'high'), escalado: uso('claude-opus-5-5', 'medium'), revision: uso('claude-sonnet-5-5', 'high'),
    suite: uso('claude-sonnet-5-5', 'medium'), pr: uso('claude-sonnet-5-5', 'low'), aporte: uso('claude-sonnet-5-5', 'medium'),
  },
  presupuesto: { sistema: 1200, fabrica: 500, memorias: 400, maxMemorias: 8, historial: 600, maxMensajes: 6, respuesta: 700 },
} as unknown as ConfigModelos;

const paso = (id: string, areaId: Carril['pasos'][number]['areaId'], agenteId: string, herramientas: string[] = [], extra = {}) =>
  ({ id, areaId, agenteId, modelo: 'sonnet' as const, herramientas, requiereAprobacion: agenteId === 'johan', obligatorio: true, ...extra });

const AJUSTE: Carril = {
  id: 'ajuste', nombre: 'Ajuste', topeSemanal: 5, maxOpcionales: 2, maxTokensCorrida: 1_000_000, pasos: [
    paso('aj-brief', 'gerencia', 'juan', ['Read', 'Grep', 'Glob']),
    paso('aj-spec', 'producto', 'tiffanni', ['Read', 'Write']),
    paso('aj-legal', 'administracion', 'maria-elena', ['Read'], { obligatorio: false, cuando: 'Sumar cuando toca datos personales' }),
    paso('aj-impl', 'desarrollo', 'johnatan', ['Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob']),
    paso('aj-revision', 'desarrollo', 'asley', ['Read', 'Grep', 'Glob', 'Bash']),
    paso('aj-suite', 'qa', 'brayan', ['Read', 'Bash']),
    paso('aj-pr', 'devsecops', 'luisa', ['Read', 'Bash']),
    paso('aj-fusion', 'gerencia', 'johan'),
  ],
};

const persona = (nombre: string, areaId: string) => ({ nombre, cargo: `Cargo de ${nombre}`, areaId, perfil: `<trabajo>Perfil de ${nombre}.</trabajo>` });
const PERSONAJES = {
  juan: persona('Juan', 'gerencia'), tiffanni: persona('Tiffanni', 'producto'), camila: persona('Camila', 'desarrollo'),
  johnatan: persona('Johnatan', 'desarrollo'), asley: persona('Asley', 'desarrollo'), brayan: persona('Brayan', 'qa'),
  luisa: persona('Luisa', 'devsecops'), 'maria-elena': persona('María Elena', 'administracion'),
} as never;

const INSTRUCCIONES = {
  spec: '<tarea>PASO-SPEC</tarea>', 'impl-prueba': '<tarea>PASO-PRUEBA</tarea>', 'impl-codigo': '<tarea>PASO-CODIGO</tarea>',
  revision: '<tarea>PASO-REVISION</tarea>', suite: '<tarea>PASO-SUITE</tarea>', pr: '<tarea>PASO-PR</tarea>', aporte: '<tarea>PASO-APORTE</tarea>',
};

const BRIEF = (ruta = [{ pasoId: 'aj-brief', origen: 'base' }]) => JSON.stringify({
  carrilId: 'ajuste', areaId: 'producto', motivo: 'Es un cambio pequeño.', ruta, supuestos: [], preguntas: [],
  prompt: '<brief id="p" carril="ajuste" area="producto">\n  <objetivo>Mostrar el envío gratis en el carrito.</objetivo>\n</brief>',
});

/** Qué responde cada agente, según las instrucciones de su paso; las funciones pueden "escribir" archivos. */
type Guion = Partial<Record<keyof typeof INSTRUCCIONES | 'brief', (l: LlamadaIA) => string>>;

function montar(o: { guion?: Guion; contenedor?: ContenedorFalso; prs?: PrsFalsos | null; carril?: Carril } = {}) {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo('2026-12-16T10:00');
  const ia = new IaFalsa();
  const copias = new CopiasFalsas();
  const contenedor = o.contenedor ?? new ContenedorFalso();
  const prs = o.prs === undefined ? new PrsFalsos() : o.prs;
  almacen.ajustes['github.seguidos'] = ['JohanTaborda/tienda'];
  const guion: Required<Guion> = {
    brief: () => BRIEF(),
    spec: () => JSON.stringify({ spec: '## Objetivo\nMostrar el envío gratis desde $ 100.000 en el carrito.', especialista: 'camila', resumen: 'Spec del envío gratis.' }),
    'impl-prueba': () => { copias.cambios = ['src/carrito.test.ts']; return JSON.stringify({ resumen: 'Prueba del envío gratis.' }); },
    'impl-codigo': () => { copias.cambios = ['src/carrito.ts']; return JSON.stringify({ resumen: 'Calcula el envío gratis.' }); },
    revision: () => JSON.stringify({ aprobado: true, comentarios: '', resumen: 'Código claro.' }),
    suite: () => JSON.stringify({ verde: true, resumen: 'Cubre los criterios.', observaciones: '' }),
    pr: () => JSON.stringify({ titulo: 'feat(carrito): mostrar el envío gratis', resumen: 'Muestra el envío gratis.' }),
    aporte: () => JSON.stringify({ resumen: 'Sin datos personales.', aporte: 'No toca datos personales.' }),
    ...o.guion,
  };
  ia.porDefecto = 'sin guion';
  const responder = ia.responder.bind(ia);
  ia.responder = async (l, f) => {
    if (!ia.respuestas.length) {
      const clave = l.uso === 'brief' ? 'brief' : (Object.keys(INSTRUCCIONES) as (keyof typeof INSTRUCCIONES)[]).find((k) => l.sistema.includes(INSTRUCCIONES[k]));
      if (clave) ia.respuestas.push(guion[clave](l));
    }
    return responder(l, f);
  };
  const deps = { almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids('x') };
  const github = crearMonitorGithub({ publicador, tieneToken: false });
  const monitor = crearMonitorClaude({ almacen, publicador, reloj, alertas: ALERTAS, ia, modelos: MODELOS, estado: github.estado, apiKey: false, tokenFecha: '2026-12-16' });
  const sincronizados: number[] = [];
  const procesados: PrRemoto[] = [];
  const carriles = crearCarriles({
    ...deps, ia, monitor, copias, contenedor, prs, carriles: [o.carril ?? AJUSTE], modelos: MODELOS, personajes: PERSONAJES,
    promptTrabajo: 'Trabajas en JT Factory. Eres {{nombre}}, {{cargo}}.', instruccionesBrief: '<tarea>Arma el brief.</tarea>', instruccionesPasos: INSTRUCCIONES,
    carpetaSinRepo: 'C:/fabrica/trabajo', sincronizar: () => sincronizados.push(1), procesarPr: (pr) => procesados.push(pr),
  });
  const despachar = crearDespacharDecision({ ...deps, acciones: carriles.acciones });
  return { almacen, publicador, ia, copias, contenedor, prs, carriles, despachar, sincronizados, procesados };
}

const pedido = { texto: 'Mostrar el envío gratis en el carrito', modo: 'ajuste' as const, repo: 'JohanTaborda/tienda', revisar: false };
/** La suite falla con la prueba nueva (rojo) y pasa con el código (verde). */
const ROJO_VERDE = () => { const c = new ContenedorFalso(); c.resultados = [{ codigo: 1, salida: '1 failed' }]; return c; };
const corrida = (s: ReturnType<typeof montar>) => s.almacen.corridas[0];
const llamadasDe = (s: ReturnType<typeof montar>, instrucciones: keyof typeof INSTRUCCIONES) => s.ia.llamadas.filter((l) => l.sistema.includes(INSTRUCCIONES[instrucciones]));

describe('carril Ajuste de punta a punta', () => {
  it('del brief al PR: cada área en su turno, la prueba antes que el código y la corrida espera la fusión', async () => {
    const s = montar({ contenedor: ROJO_VERDE() });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();

    const c = corrida(s);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', pasoActual: 6, rama: 'feature/corrida-1-mostrar-el-envio-gratis-en', prUrl: 'https://github.com/JohanTaborda/tienda/pull/8', prNumero: 8, ci: 'pendiente', especialista: 'camila' });
    expect(c.motivoEspera).toBeUndefined();
    expect(c.registro!.map((r) => `${r.agenteId}:${r.resultado}`)).toEqual(['tiffanni:ok', 'camila:ok', 'asley:ok', 'brayan:ok', 'luisa:ok']);
    // En el historial, la prueba aparece antes que el código, cada una en su commit.
    expect(s.copias.commits.map((x) => x.mensaje.split('\n')[0])).toEqual(['test: agregar la prueba de la corrida 1', 'feat: implementar la corrida 1']);
    expect(c.archivosPrueba).toEqual(['src/carrito.test.ts']);
    expect(c.registro![1]).toMatchObject({ commit: 's2', archivos: ['src/carrito.test.ts', 'src/carrito.ts'], modelo: 'claude-sonnet-5-5' });
    expect(c.spec).toMatch(/envío gratis/);

    // Implementa la especialista que eligió la spec, con "ejecutar" (Docker) y nunca Bash.
    const impl = llamadasDe(s, 'impl-codigo')[0]!;
    expect(impl.personajeId).toBe('camila');
    expect(impl.herramientas!.permitidas).toContain(HERRAMIENTA_EJECUTAR);
    expect(impl.herramientas!.permitidas).not.toContain('Bash');
    expect(impl.mensaje).toContain('<spec>');
    expect(llamadasDe(s, 'spec')[0]!.herramientas!.permitidas).toEqual(['Read', 'Grep', 'Glob']);
    // La suite corre en Docker con la carpeta de la corrida y su volumen de node_modules.
    expect(s.contenedor.ejecuciones.map((e) => e.comando)).toEqual(['npm ci && npm test', 'npm ci && npm test', 'npm ci && npm test']);
    expect(s.contenedor.ejecuciones[0]).toMatchObject({ carpeta: c.carpeta, volumen: 'jtf-c-1-nm', imagen: 'node:24-bookworm' });

    // Juan lleva el brief a Producto y cada responsable lleva su entrega al área siguiente.
    const caminatas = s.publicador.mensajes.filter((m) => m.tipo === 'personaje.mover').map((m) => m.tipo === 'personaje.mover' && `${m.id}:${m.origenAreaId}>${m.destinoAreaId}`);
    expect(caminatas).toEqual(['juan:gerencia>producto', 'tiffanni:producto>desarrollo', 'asley:desarrollo>qa', 'brayan:qa>devsecops', 'luisa:devsecops>gerencia']);

    // Luisa abre el PR hacia develop con la spec y los pasos; GitHub se consulta enseguida.
    expect(s.copias.subidas).toEqual([{ carpeta: c.carpeta, rama: c.rama }]);
    expect(s.prs!.creados[0]).toMatchObject({ repo: 'JohanTaborda/tienda', rama: c.rama, base: 'develop', titulo: 'feat(carrito): mostrar el envío gratis' });
    expect(s.prs!.creados[0]!.cuerpo).toMatch(/## Spec[\s\S]*envío gratis[\s\S]*## Pasos de la corrida[\s\S]*Camila/);
    expect(s.sincronizados).toHaveLength(1);
    expect(s.almacen.consumo.map((x) => x.uso)).toEqual(['brief', 'spec', 'implementacion', 'implementacion', 'revision', 'suite', 'pr']);

    // La cola no la vuelve a tomar: espera la fusión.
    s.carriles.bombear();
    expect(corrida(s).motivoEspera ?? ESPERA_FUSION).toBe(ESPERA_FUSION);
  });

  it('al fusionar el PR la corrida termina, se borra su copia y la carpeta proyecto se actualiza', async () => {
    const s = montar({ contenedor: ROJO_VERDE() });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    const pr: PullRequest = { numero: 8, titulo: 't', repo: 'JohanTaborda/tienda', url: c.prUrl!, rama: c.rama!, corridaId: c.id, estado: 'abierto', ci: 'verde', abierto: 'x' };
    s.carriles.alCambiarPrs([pr]);
    expect(corrida(s).ci).toBe('verde');
    s.carriles.alCambiarPrs([{ ...pr, estado: 'cambios' }]);
    expect(corrida(s).estado).toBe('esperando_aprobacion');
    s.carriles.alCambiarPrs([{ ...pr, estado: 'fusionado' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s)).toMatchObject({ estado: 'terminada', fin: '2026-12-16T10:00', limpia: true });
    expect(s.copias.borradas).toEqual([c.carpeta]);
    expect(s.contenedor.volumenesBorrados).toEqual(['jtf-c-1-nm']);
    expect(s.copias.proyectos).toEqual(['JohanTaborda/tienda']);
    expect(s.prs!.ramasBorradas).toEqual([]);
  });

  it('si la copia está en uso al fusionar, la limpieza se reintenta al volver a arrancar', async () => {
    const s = montar({ contenedor: ROJO_VERDE() });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    s.copias.fallaBorrar = new Error('EBUSY: resource busy or locked');
    s.carriles.alCambiarPrs([{ numero: 8, titulo: 't', repo: 'JohanTaborda/tienda', url: c.prUrl!, rama: c.rama!, corridaId: c.id, estado: 'fusionado', ci: 'verde', abierto: 'x' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s)).toMatchObject({ estado: 'terminada' });
    expect(corrida(s).limpia).toBeUndefined();
    expect(s.copias.proyectos).toEqual(['JohanTaborda/tienda']);
    expect(s.almacen.actividad.map((a) => a.texto)).toContainEqual(expect.stringMatching(/No se pudo borrar la copia de la corrida #1.*se reintenta al arrancar/));

    s.copias.fallaBorrar = null;
    s.carriles.retomar();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.copias.borradas).toEqual([c.carpeta]);
    expect(corrida(s).limpia).toBe(true);
    s.carriles.retomar();
    await new Promise((r) => setTimeout(r, 0));
    expect(s.copias.borradas).toHaveLength(1);
  });

  it('al cerrar el PR sin fusionar la corrida queda cancelada y su rama se borra', async () => {
    const s = montar({ contenedor: ROJO_VERDE() });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    s.carriles.alCambiarPrs([{ numero: 8, titulo: 't', repo: 'JohanTaborda/tienda', url: c.prUrl!, rama: c.rama!, corridaId: c.id, estado: 'cerrado', ci: 'verde', abierto: 'x' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s).estado).toBe('cancelada');
    expect(s.prs!.ramasBorradas).toEqual([c.rama]);
    expect(s.copias.proyectos).toEqual([]);
  });

  it('la revisión de Asley pide cambios: vuelve a Desarrollo con sus comentarios, sin reescribir la prueba', async () => {
    let revisiones = 0;
    const s = montar({
      contenedor: ROJO_VERDE(),
      guion: { revision: () => JSON.stringify(++revisiones === 1 ? { aprobado: false, comentarios: 'Falta el carrito vacío.', resumen: 'Pide cambios.' } : { aprobado: true, comentarios: '', resumen: 'Ahora sí.' }) },
    });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', vueltas: 1, prNumero: 8 });
    expect(c.pendiente).toBeUndefined();
    expect(llamadasDe(s, 'impl-prueba')).toHaveLength(1);
    expect(llamadasDe(s, 'impl-codigo')[1]!.mensaje).toContain('<pendiente>\nFalta el carrito vacío.\n</pendiente>');
    expect(s.copias.commits.map((x) => x.mensaje.split('\n')[0])).toEqual(['test: agregar la prueba de la corrida 1', 'feat: implementar la corrida 1', 'feat: implementar la corrida 1']);
    expect(c.registro!.map((r) => `${r.agenteId}:${r.resultado}`)).toEqual(['tiffanni:ok', 'camila:ok', 'asley:rechazado', 'camila:ok', 'asley:ok', 'brayan:ok', 'luisa:ok']);
  });

  it('si Desarrollo cambia la prueba que escribió primero, el paso se rechaza y se deshace; a la tercera escala a Opus y luego espera a Johan', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), guion: { 'impl-codigo': () => { s.copias.cambios = ['src/carrito.test.ts', 'src/carrito.ts']; return JSON.stringify({ resumen: 'Cambié la prueba.' }); } } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', pasoActual: 2, intentosPaso: 3 });
    expect(c.error).toMatch(/Cambió las pruebas que escribió primero \(src\/carrito\.test\.ts\)/);
    expect(s.copias.descartes).toBe(3);
    expect(llamadasDe(s, 'impl-prueba')).toHaveLength(1);
    expect(llamadasDe(s, 'impl-codigo').map((l) => l.uso)).toEqual(['implementacion', 'implementacion', 'escalado']);
    expect(llamadasDe(s, 'impl-codigo')[2]!.modelo.modelo).toBe('claude-opus-5-5');
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados')!;
    expect(d).toMatchObject({ corridaId: c.id, prioridad: 'alta', areaOrigenId: 'desarrollo', estado: 'pendiente' });
    expect(d.opciones.map((o) => o.accion)).toEqual(['aprobar_paso', 'cancelar_corrida']);

    // Johan pide reintentar: la corrida vuelve a la cola desde el mismo paso, con los intentos en cero.
    s.copias.cambios = [];
    expect(await s.despachar(d.id, 'reintentar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    await s.carriles.esperar();
    expect(llamadasDe(s, 'impl-codigo')).toHaveLength(6);
  });

  it('una prueba que ya pasa sin el cambio no sirve: el paso se reintenta y la prueba no queda en un commit', async () => {
    let intentos = 0;
    const contenedor = new ContenedorFalso();
    contenedor.resultados = [{ codigo: 0 }, { codigo: 1, salida: '1 failed' }];
    const s = montar({ contenedor, guion: { 'impl-prueba': () => { intentos++; s.copias.cambios = ['src/carrito.test.ts']; return JSON.stringify({ resumen: 'Prueba.' }); } } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(intentos).toBe(2);
    expect(corrida(s).registro![1]).toMatchObject({ agenteId: 'camila', resultado: 'fallo', resumen: 'La prueba nueva ya pasa sin el cambio: no comprueba lo que pide la spec.' });
    expect(s.copias.commits[0]!.mensaje).toMatch(/^test:/);
    expect(corrida(s).prNumero).toBe(8);
  });

  it('la suite en rojo vuelve a Desarrollo con la salida, sin llamar a Brayan', async () => {
    const contenedor = new ContenedorFalso();
    contenedor.resultados = [{ codigo: 1 }, { codigo: 0 }, { codigo: 1, salida: 'FAIL carrito vacío' }];
    const s = montar({ contenedor });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c.registro!.map((r) => `${r.agenteId}:${r.resultado}`).slice(0, 4)).toEqual(['tiffanni:ok', 'camila:ok', 'asley:ok', 'brayan:rechazado']);
    expect(llamadasDe(s, 'impl-codigo')[1]!.mensaje).toMatch(/<pendiente>\nLa suite quedó en rojo:\nFAIL carrito vacío/);
    expect(llamadasDe(s, 'suite')).toHaveLength(1);
    expect(c).toMatchObject({ vueltas: 1, prNumero: 8 });
  });

  it('el aporte de otra área en la ruta llega a los pasos siguientes', async () => {
    // Los pasos opcionales de Juan llegan en la parte 5: aquí el paso legal va en la ruta base.
    const conLegal = { ...AJUSTE, pasos: AJUSTE.pasos.map((x) => (x.id === 'aj-legal' ? { ...x, obligatorio: true, cuando: undefined } : x)) };
    const s = montar({ contenedor: ROJO_VERDE(), carril: conLegal });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(llamadasDe(s, 'aporte')[0]!.personajeId).toBe('maria-elena');
    expect(llamadasDe(s, 'aporte')[0]!.herramientas!.permitidas).toEqual(['Read']);
    expect(llamadasDe(s, 'impl-prueba')[0]!.mensaje).toContain('## María Elena (hace la revisión legal)\nNo toca datos personales.');
    expect(corrida(s)).toMatchObject({ pasoActual: 7, estado: 'esperando_aprobacion' });
  });

  it('sin GITHUB_TOKEN_AGENTES la corrida espera antes del PR', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), prs: null });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(corrida(s)).toMatchObject({ estado: 'en_cola', pasoActual: 5 });
    expect(corrida(s).motivoEspera).toMatch(/GITHUB_TOKEN_AGENTES/);
  });

  it('los carriles que aún no están conectados esperan después del brief, sin trabajar', async () => {
    const otro: Carril = { ...AJUSTE, id: 'nueva_funcion', nombre: 'Nueva función', pasos: AJUSTE.pasos.map((x) => ({ ...x, id: x.id.replace('aj-', 'nf-') })) };
    const s = montar({ contenedor: ROJO_VERDE(), carril: otro, guion: { brief: () => BRIEF().replace('"carrilId":"ajuste"', '"carrilId":"nueva_funcion"') } });
    s.carriles.recibir({ ...pedido, modo: 'nueva_funcion' as never });
    await s.carriles.esperar();
    expect(corrida(s)).toMatchObject({ estado: 'en_cola', pasoActual: 1 });
    expect(corrida(s).motivoEspera).toMatch(/Nueva función llega en la parte 3/);
    expect(llamadasDe(s, 'spec')).toHaveLength(0);
    expect(s.contenedor.ejecuciones).toHaveLength(0);
  });

  it('al pasar el tope de tokens la corrida se detiene y pide una decisión', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), carril: { ...AJUSTE, maxTokensCorrida: 2000 } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(corrida(s)).toMatchObject({ estado: 'esperando_aprobacion', pasoActual: 2 });
    expect(corrida(s).error).toMatch(/tope de 2\.000 tokens/);
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'reintentos_agotados')).toHaveLength(1);
  });
});

describe('la bandeja con las corridas', () => {
  const prAbierto = (ci: PullRequest['ci']): PullRequest => ({ numero: 8, titulo: 'feat: x', repo: 'JohanTaborda/tienda', url: 'https://github.com/JohanTaborda/tienda/pull/8', rama: 'feature/corrida-1-x', corridaId: 'c-1', estado: 'abierto', ci, abierto: '2026-12-16', sha: 'abc' });
  const tarjeta = { id: 'd-pr', tipo: 'revisar_pr' as const, titulo: 'PR #8', contexto: 'x', areaOrigenId: 'devsecops' as const, prUrl: 'https://github.com/JohanTaborda/tienda/pull/8', corridaId: 'c-1', prioridad: 'media' as const, estado: 'pendiente' as const, creada: '2026-12-16',
    opciones: [{ id: 'fusionar', texto: 'Fusionar', accion: 'aprobar_paso' as const }, { id: 'archivar', texto: 'Archivar', accion: 'archivar' as const }] };

  it('Fusionar solo con el CI en verde: fusiona con el token de los agentes y el motor recibe el PR fusionado', async () => {
    const s = montar();
    s.almacen.guardar({ prs: [prAbierto('pendiente')], decisiones: [tarjeta] });
    expect(await s.despachar('d-pr', 'fusionar')).toMatchObject({ ok: false, codigo: 'fallo', mensaje: expect.stringMatching(/CI quede en verde/) });
    expect(s.prs!.fusionados).toEqual([]);

    s.almacen.guardar({ prs: [prAbierto('verde')] });
    expect(await s.despachar('d-pr', 'fusionar')).toEqual({ ok: true });
    expect(s.prs!.fusionados).toEqual([{ repo: 'JohanTaborda/tienda', numero: 8, sha: 'abc' }]);
    expect(s.almacen.decisiones.find((d) => d.id === 'd-pr')).toMatchObject({ estado: 'resuelta', resultado: 'PR #8 fusionado desde la bandeja.' });
    await new Promise((r) => setTimeout(r, 0));
    expect(s.procesados).toEqual([expect.objectContaining({ numero: 8, estado: 'fusionado', rama: 'feature/corrida-1-x' })]);
  });

  it('si GitHub no deja fusionar, la tarjeta sigue pendiente con el motivo', async () => {
    const s = montar();
    s.prs!.fallaFusion = new Error('GITHUB_TOKEN_AGENTES no tiene permiso para fusionar el PR #8.');
    s.almacen.guardar({ prs: [prAbierto('verde')], decisiones: [tarjeta] });
    expect(await s.despachar('d-pr', 'fusionar')).toMatchObject({ ok: false, codigo: 'fallo', mensaje: expect.stringMatching(/no tiene permiso/) });
    expect(s.almacen.decisiones.find((d) => d.id === 'd-pr')!.estado).toBe('pendiente');
  });

  it('Cancelar corrida la deja cancelada y borra su copia', async () => {
    const s = montar({ guion: { revision: () => JSON.stringify({ aprobado: false, comentarios: 'No.', resumen: 'No.' }) }, contenedor: ROJO_VERDE() });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados')!;
    expect(await s.despachar(d.id, 'cancelar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s)).toMatchObject({ estado: 'cancelada' });
    expect(s.copias.borradas).toEqual([corrida(s).carpeta]);
  });
});

describe('ayudas del trabajo', () => {
  it('reconoce los archivos de prueba', () => {
    expect(['src/a.test.ts', 'src/a.spec.tsx', 'tests/a.ts', 'src/__tests__/a.js', 'test/a.py'].every(esArchivoDePrueba)).toBe(true);
    expect(['src/a.ts', 'src/testing.ts', 'src/contest.ts'].some(esArchivoDePrueba)).toBe(false);
  });

  it('el título del PR queda en Conventional Commits y con máximo 72 caracteres', () => {
    expect(tituloDePr('feat(carrito): mostrar el envío gratis.', false)).toBe('feat(carrito): mostrar el envío gratis');
    expect(tituloDePr('Mostrar el envío gratis', false)).toBe('feat: mostrar el envío gratis');
    expect(tituloDePr('Arreglar el total', true)).toBe('fix: arreglar el total');
    expect(tituloDePr(`feat: ${'x'.repeat(100)}`, false)).toHaveLength(72);
  });
});
