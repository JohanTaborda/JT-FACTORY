import { describe, expect, it } from 'vitest';
import { decisionDeHallazgo } from '../../domain/auditoria';
import type { Carril, ConfigModelos, PullRequest, Hallazgo } from '@jt/shared';
import { ALERTAS, ids } from '../../../test/datos';
import { AdjuntosFalsos, AlmacenMemoria, ArchivosFalsos, ContenedorFalso, ImportadorFalso, CopiasFalsas, IaFalsa, PrsFalsos, PublicadorMemoria, RelojFijo, StitchFalso } from '../../../test/dobles';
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
    hallazgo: uso('claude-sonnet-5-5', 'medium'), diagnostico: uso('claude-sonnet-5-5', 'medium'), diseno: uso('claude-sonnet-5-5', 'medium'), pruebas: uso('claude-sonnet-5-5', 'medium'), plan: uso('claude-sonnet-5-5', 'high'), seguridad: uso('claude-opus-5-5', 'high'),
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
  carolina: persona('Carolina', 'producto'), andres: persona('Andrés', 'desarrollo'), samuel: persona('Samuel', 'devsecops'),
  martin: persona('Martín', 'auditoria'),
} as never;

const INSTRUCCIONES = {
  spec: '<tarea>PASO-SPEC</tarea>', 'impl-prueba': '<tarea>PASO-PRUEBA</tarea>', 'impl-codigo': '<tarea>PASO-CODIGO</tarea>',
  revision: '<tarea>PASO-REVISION</tarea>', suite: '<tarea>PASO-SUITE</tarea>', pr: '<tarea>PASO-PR</tarea>', aporte: '<tarea>PASO-APORTE</tarea>',
  diseno: '<tarea>PASO-DISENO</tarea>', pruebas: '<tarea>PASO-PRUEBAS</tarea>', plan: '<tarea>PASO-PLAN</tarea>', seguridad: '<tarea>PASO-SEGURIDAD</tarea>',
  hallazgo: '<tarea>PASO-HALLAZGO</tarea>', 'prueba-error': '<tarea>PASO-PRUEBA-ERROR</tarea>', datos: '<tarea>PASO-DATOS</tarea>', 'suite-pruebas': '<tarea>PASO-SUITE-PRUEBAS</tarea>', diagnostico: '<tarea>PASO-DIAGNOSTICO</tarea>',
};

const BRIEF = (ruta = [{ pasoId: 'aj-brief', origen: 'base' }]) => JSON.stringify({
  carrilId: 'ajuste', areaId: 'producto', motivo: 'Es un cambio pequeño.', ruta, supuestos: [], preguntas: [],
  prompt: '<brief id="p" carril="ajuste" area="producto">\n  <objetivo>Mostrar el envío gratis en el carrito.</objetivo>\n</brief>',
});

/** Qué responde cada agente, según las instrucciones de su paso; las funciones pueden "escribir" archivos. */
type Guion = Partial<Record<keyof typeof INSTRUCCIONES | 'brief', (l: LlamadaIA) => string>>;

function montar(o: { guion?: Guion; contenedor?: ContenedorFalso; prs?: PrsFalsos | null; carril?: Carril; stitch?: StitchFalso | null } = {}) {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const reloj = new RelojFijo('2026-12-16T10:00');
  const ia = new IaFalsa();
  const copias = new CopiasFalsas();
  const contenedor = o.contenedor ?? new ContenedorFalso();
  const prs = o.prs === undefined ? new PrsFalsos() : o.prs;
  const stitch = o.stitch === undefined ? new StitchFalso() : o.stitch;
  const archivos = new ArchivosFalsos();
  archivos.alEscribir = (ruta) => { copias.cambios.push(ruta); };
  const adjuntos = new AdjuntosFalsos();
  const importador = new ImportadorFalso();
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
    diseno: () => JSON.stringify({ diseno: '## Pantallas\nDetalle del producto con foto, precio y botón Agregar.', pantallas: [{ titulo: 'Detalle del producto', pantalla: 'projects/100/screens/a1' }], resumen: 'Diseño del detalle.' }),
    pruebas: () => { copias.cambios = ['src/detalle.test.ts']; return JSON.stringify({ resumen: 'Pruebas de aceptación del detalle.' }); },
    plan: () => JSON.stringify({ plan: '## Plan\nSolo frontend: una vista de detalle nueva y su ruta.', especialistas: ['camila'], resumen: 'Plan de frontend.' }),
    seguridad: () => JSON.stringify({ aprobado: true, hallazgos: '', resumen: 'Sin hallazgos.' }),
    hallazgo: () => JSON.stringify({ spec: '## Qué pasa\nEl contador del carrito no se actualiza al vaciarlo.', especialista: 'camila', resumen: 'El contador no se actualiza al vaciar.' }),
    'prueba-error': () => { copias.cambios = ['src/contador.test.ts']; return JSON.stringify({ resumen: 'Prueba que reproduce el contador desactualizado.' }); },
    datos: () => { copias.cambios = ['db/esquema.sql']; return JSON.stringify({ resumen: 'Agrega la columna envio_gratis.' }); },
    'suite-pruebas': () => { copias.cambios = ['src/carrito.test.ts']; return JSON.stringify({ resumen: 'Quité la variable sin usar.' }); },
    diagnostico: () => JSON.stringify({ responsable: 'johan', instrucciones: '', resumen: 'Ningún área puede arreglarlo.' }),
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
  const antesDeLimpiar: string[] = [];
  const carriles = crearCarriles({
    ...deps, ia, monitor, copias, contenedor, prs, stitch, archivos, adjuntos, importador, carriles: [o.carril ?? AJUSTE], modelos: MODELOS, personajes: PERSONAJES,
    promptTrabajo: 'Trabajas en JT Factory. Eres {{nombre}}, {{cargo}}.', instruccionesBrief: '<tarea>Arma el brief.</tarea>', instruccionesPasos: INSTRUCCIONES,
    carpetaSinRepo: 'C:/fabrica/trabajo', sincronizar: () => sincronizados.push(1), procesarPr: (pr) => procesados.push(pr),
    antesDeLimpiar: async (id) => { antesDeLimpiar.push(id); },
  });
  const despachar = crearDespacharDecision({ ...deps, acciones: carriles.acciones });
  return { almacen, publicador, ia, copias, contenedor, prs, stitch, archivos, adjuntos, importador, carriles, despachar, sincronizados, procesados, antesDeLimpiar };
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
    // Antes de borrar se detiene la vista previa de esa corrida, si es la que está abierta.
    expect(s.antesDeLimpiar).toEqual(['c-1']);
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
    expect(d.opciones.map((o) => o.accion)).toEqual(['aprobar_paso', 'mandar_a_calidad', 'cancelar_corrida']);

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

  it('si el error está en su propia prueba, Brayan la corrige: no vuelve a Desarrollo, que no puede tocarla', async () => {
    let revisiones = 0;
    const s = montar({ contenedor: ROJO_VERDE(), guion: { suite: () => (++revisiones === 1
      ? JSON.stringify({ verde: false, enPruebas: true, resumen: 'La compilación falla en la prueba nueva.', observaciones: 'src/carrito.test.ts: TS6133, una variable sin usar.' })
      : JSON.stringify({ verde: true, resumen: 'Cubre los criterios.', observaciones: '' })) } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(llamadasDe(s, 'suite-pruebas')).toHaveLength(1);
    expect(llamadasDe(s, 'suite-pruebas')[0]!.mensaje).toContain('src/carrito.test.ts: TS6133');
    expect(llamadasDe(s, 'impl-codigo')).toHaveLength(1);
    expect(s.copias.commits.at(-1)!.mensaje).toMatch(/^test: corregir la prueba de la corrida/);
    expect(c.commitPrueba).toBe(s.copias.commits.at(-1)!.sha);
    expect(c.vueltas ?? 0).toBe(0);
    expect(c.prNumero).toBe(8);
  });

  it('al corregir su prueba, si Brayan toca otro archivo se deshace y el paso se reintenta', async () => {
    let revisiones = 0;
    const s = montar({ contenedor: ROJO_VERDE(), guion: {
      suite: () => (++revisiones === 1
        ? JSON.stringify({ verde: false, enPruebas: true, resumen: 'Falla la prueba.', observaciones: 'TS6133.' })
        : JSON.stringify({ verde: true, resumen: 'Cubre los criterios.', observaciones: '' })),
      'suite-pruebas': () => { s.copias.cambios = ['src/carrito.test.ts', 'src/carrito.ts']; return JSON.stringify({ resumen: 'Cambié también el código.' }); },
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const fallo = corrida(s).registro!.find((r) => r.resultado === 'fallo');
    expect(fallo).toMatchObject({ agenteId: 'brayan', resumen: expect.stringMatching(/Al corregir su prueba cambió otros archivos \(src\/carrito\.ts\)/) });
    expect(s.copias.commits.some((x) => /corregir la prueba/.test(x.mensaje))).toBe(false);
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

  it('los carriles en pausa (Investigar y Campaña) esperan después del brief, sin trabajar', async () => {
    const otro: Carril = { ...AJUSTE, id: 'investigar', nombre: 'Investigar', pasos: AJUSTE.pasos.map((x) => ({ ...x, id: x.id.replace('aj-', 'in-') })) };
    const s = montar({ contenedor: ROJO_VERDE(), carril: otro, guion: { brief: () => BRIEF().replace('"carrilId":"ajuste"', '"carrilId":"investigar"') } });
    s.carriles.recibir({ ...pedido, carrilId: 'investigar' });
    await s.carriles.esperar();
    expect(corrida(s)).toMatchObject({ estado: 'en_cola', pasoActual: 1 });
    expect(corrida(s).motivoEspera).toMatch(/El carril Investigar está en pausa/);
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

describe('Calidad diagnostica cuando una corrida se traba', () => {
  const sinCambios = (s: { copias: CopiasFalsas }) => { s.copias.cambios = []; return JSON.stringify({ resumen: 'No cambié nada.' }); };

  it('un paso que agota sus intentos no pregunta a Johan: Brayan encuentra al responsable y la corrida sigue', async () => {
    let impl = 0;
    const s = montar({ contenedor: ROJO_VERDE(), guion: {
      'impl-codigo': () => (++impl <= 3 ? sinCambios(s) : (s.copias.cambios = ['src/carrito.ts'], JSON.stringify({ resumen: 'Calcula el envío.' }))),
      diagnostico: () => JSON.stringify({ responsable: 'aj-spec', instrucciones: 'La spec no dice desde qué monto es gratis el envío.', resumen: 'Falta el monto en la spec.' }),
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'reintentos_agotados')).toHaveLength(0);
    expect(llamadasDe(s, 'diagnostico')).toHaveLength(1);
    expect(llamadasDe(s, 'diagnostico')[0]!).toMatchObject({ personajeId: 'brayan', uso: 'diagnostico' });
    expect(llamadasDe(s, 'diagnostico')[0]!.mensaje).toMatch(/No cambió ningún archivo/);
    expect(llamadasDe(s, 'spec')).toHaveLength(2);
    expect(llamadasDe(s, 'spec')[1]!.mensaje).toContain('<pendiente>\nLa spec no dice desde qué monto es gratis el envío.\n</pendiente>');
    expect(c.registro!.some((r) => r.pasoId === 'diagnostico' && r.agenteId === 'brayan' && /Falta el monto/.test(r.resumen))).toBe(true);
    expect(c).toMatchObject({ diagnosticos: 1, prNumero: 8 });
  });

  it('si el error está en las pruebas, Brayan las corrige y la corrida vuelve a Desarrollo, que sigue aunque su código ya cumpla', async () => {
    let revisiones = 0;
    let impl = 0;
    const s = montar({ contenedor: ROJO_VERDE(), guion: {
      suite: () => (++revisiones <= 3
        ? JSON.stringify({ verde: false, resumen: 'Falla el build.', observaciones: 'npm run build falla.' })
        : JSON.stringify({ verde: true, resumen: 'Cubre los criterios.', observaciones: '' })),
      'impl-codigo': () => (++impl <= 3 ? (s.copias.cambios = ['src/carrito.ts'], JSON.stringify({ resumen: 'Ajusté el código.' })) : sinCambios(s)),
      diagnostico: () => JSON.stringify({ responsable: 'pruebas', instrucciones: 'src/carrito.test.ts: TS6133, una variable sin usar.', resumen: 'El error está en la prueba.' }),
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'reintentos_agotados')).toHaveLength(0);
    expect(llamadasDe(s, 'suite-pruebas')).toHaveLength(1);
    expect(llamadasDe(s, 'suite-pruebas')[0]!.mensaje).toContain('TS6133');
    const corregida = s.copias.commits.find((x) => /^test: corregir la prueba/.test(x.mensaje))!;
    expect(c.commitPrueba).toBe(corregida.sha);
    expect(llamadasDe(s, 'impl-codigo')[3]!.mensaje).toMatch(/Brayan corrigió las pruebas: Quité la variable sin usar\./);
    expect(c.registro!.filter((r) => r.agenteId === 'camila').at(-1)).toMatchObject({ resultado: 'ok' });
    expect(c).toMatchObject({ diagnosticos: 1, prNumero: 8 });
  });

  it('si Brayan ve que nadie del equipo puede arreglarlo, la corrida se detiene con su explicación y la tarjeta trae Mandar a Calidad', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), guion: { 'impl-codigo': () => sinCambios(s) } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados')!;
    expect(d.contexto).toMatch(/Brayan \(Calidad\) lo revisó: Ningún área puede arreglarlo\./);
    expect(d.opciones.map((o) => o.texto)).toEqual(['Reintentar', 'Mandar a Calidad', 'Cancelar corrida']);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', diagnosticos: 1 });
    expect(c.diagnostico).toBeUndefined();
  });

  it('Mandar a Calidad desde la tarjeta: Brayan diagnostica otra vez y la corrida sigue con el responsable', async () => {
    let diagnosticos = 0;
    let impl = 0;
    const s = montar({ contenedor: ROJO_VERDE(), guion: {
      'impl-codigo': () => (++impl <= 3 ? sinCambios(s) : (s.copias.cambios = ['src/carrito.ts'], JSON.stringify({ resumen: 'Calcula el envío.' }))),
      diagnostico: () => (++diagnosticos === 1
        ? JSON.stringify({ responsable: 'johan', instrucciones: '', resumen: 'No lo veo claro.' })
        : JSON.stringify({ responsable: 'aj-impl', instrucciones: 'Usa calcularEnvio de src/envio.ts.', resumen: 'Falta usar la función existente.' })),
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados')!;
    expect(await s.despachar(d.id, 'calidad')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    await s.carriles.esperar();
    expect(llamadasDe(s, 'diagnostico')).toHaveLength(2);
    expect(llamadasDe(s, 'impl-codigo').at(-1)!.mensaje).toContain('Usa calcularEnvio de src/envio.ts.');
    expect(corrida(s)).toMatchObject({ diagnosticos: 2, prNumero: 8 });
  });

  it('si una regla de la fábrica traba el paso, Brayan pide autorización; Johan autoriza y el paso sigue con esa excepción', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), guion: {
      'impl-codigo': () => { s.copias.cambios = ['src/carrito.ts', 'src/carrito.test.ts']; return JSON.stringify({ resumen: 'Ajusté el código y la prueba.' }); },
      diagnostico: () => JSON.stringify({ responsable: 'autorizacion', paso: 'aj-impl', archivos: ['src/carrito.test.ts', '.env'], instrucciones: 'La prueba protegida usa un monto viejo: Camila necesita cambiarla.', resumen: 'Una regla de la fábrica impide tocar la prueba protegida.' }),
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados' && x.estado === 'pendiente')!;
    expect(d.titulo).toMatch(/necesita tu autorización/);
    expect(d.contexto).toContain('src/carrito.test.ts');
    expect(d.contexto).not.toContain('.env');
    expect(d.opciones.map((o) => o.accion)).toEqual(['autorizar_excepcion', 'aprobar_paso', 'cancelar_corrida']);
    expect(corrida(s).autorizaciones).toEqual([{ pasoId: 'aj-impl', archivos: ['src/carrito.test.ts'], motivo: expect.stringMatching(/regla de la fábrica/), aprobada: false }]);

    expect(await s.despachar(d.id, 'autorizar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c.autorizaciones![0]!.aprobada).toBe(true);
    expect(llamadasDe(s, 'impl-codigo').at(-1)!.mensaje).toContain('<autorizacion_de_johan>');
    expect(c.registro!.filter((r) => r.pasoId === 'aj-impl').at(-1)).toMatchObject({ resultado: 'ok' });
    expect(c.prNumero).toBe(8);
    expect(s.prs!.creados[0]!.cuerpo).toMatch(/## Excepciones autorizadas por Johan[\s\S]*src\/carrito\.test\.ts/);
  });

  it('si la autorización solo pediría secretos, no se ofrece: la corrida se detiene como siempre', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), guion: {
      'impl-codigo': () => sinCambios(s),
      diagnostico: () => JSON.stringify({ responsable: 'autorizacion', paso: 'aj-impl', archivos: ['.env'], instrucciones: 'Necesita la clave.', resumen: 'Falta una clave.' }),
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados')!;
    expect(d.opciones.map((o) => o.texto)).toEqual(['Reintentar', 'Mandar a Calidad', 'Cancelar corrida']);
    expect(corrida(s).autorizaciones).toBeUndefined();
  });

  it('Reintentar desde la tarjeta le devuelve a Calidad sus diagnósticos', async () => {
    let impl = 0;
    const s = montar({ contenedor: ROJO_VERDE(), guion: { 'impl-codigo': () => (++impl <= 3 ? sinCambios(s) : (s.copias.cambios = ['src/carrito.ts'], JSON.stringify({ resumen: 'Calcula el envío.' }))) } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(corrida(s).diagnosticos).toBe(1);
    const d = s.almacen.decisiones.find((x) => x.tipo === 'reintentos_agotados')!;
    await s.despachar(d.id, 'reintentar');
    expect(corrida(s).diagnosticos).toBeUndefined();
  });

  it('un fallo del entorno no gasta un diagnóstico: la corrida se detiene directo', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), guion: { 'impl-codigo': () => { throw new Error('Cannot connect to the Docker daemon'); } } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(llamadasDe(s, 'diagnostico')).toHaveLength(0);
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'reintentos_agotados')).toHaveLength(1);
  });
});

describe('pasos opcionales de Juan en un Ajuste', () => {
  const opcional = (id: string, areaId: Carril['pasos'][number]['areaId'], agenteId: string, herramientas: string[]) =>
    paso(id, areaId, agenteId, herramientas, { obligatorio: false, clase: 'tecnico', cuando: 'Sumar cuando… (técnico)' });
  const CON_OPCIONALES: Carril = { ...AJUSTE, pasosOpcionales: true, pasos: [
    AJUSTE.pasos[0], AJUSTE.pasos[1], opcional('aj-diseno', 'producto', 'carolina', ['Read', 'Write']), AJUSTE.pasos[2],
    opcional('aj-datos', 'desarrollo', 'andres', ['Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob']), AJUSTE.pasos[3], AJUSTE.pasos[4], AJUSTE.pasos[5],
    opcional('aj-seguridad', 'devsecops', 'samuel', ['Read', 'Grep', 'Glob', 'Bash']), AJUSTE.pasos[6], AJUSTE.pasos[7],
  ] };
  const conRuta = (...agregados: string[]) => () => BRIEF([{ pasoId: 'aj-brief', origen: 'base' }, ...agregados.map((pasoId) => ({ pasoId, origen: 'agregado', motivo: `Motivo de ${pasoId}.` }))]);

  it('Juan suma a Carolina y a Samuel: diseñan y revisan en su turno, y Desarrollo recibe las pantallas', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), carril: CON_OPCIONALES, guion: { brief: conRuta('aj-diseno', 'aj-seguridad') } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c.registro!.map((r) => `${r.agenteId}:${r.resultado}`)).toEqual(['tiffanni:ok', 'carolina:ok', 'camila:ok', 'asley:ok', 'brayan:ok', 'samuel:ok', 'luisa:ok']);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', prNumero: 8 });
    expect(c.pantallas).toHaveLength(1);
    expect(s.copias.commits[0].mensaje.split('\n')[0]).toBe('docs(diseno): guardar el diseño de la corrida 1');
    expect(llamadasDe(s, 'impl-codigo')[0]!.mensaje).toMatch(/<pantallas_de_referencia>[\s\S]*pantalla-1\.png: Detalle del producto/);
    expect(s.almacen.leerPeticion(c.peticionId!)!.brief!.ruta.find((r) => r.pasoId === 'aj-diseno')).toEqual({ pasoId: 'aj-diseno', origen: 'agregado', motivo: 'Motivo de aj-diseno.' });
  });

  it('Andrés hace la parte de datos en su propio commit; después Desarrollo escribe su prueba primero', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), carril: CON_OPCIONALES, guion: { brief: conRuta('aj-datos') } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(corrida(s).registro!.map((r) => r.agenteId)).toEqual(['tiffanni', 'andres', 'camila', 'asley', 'brayan', 'luisa']);
    expect(s.copias.commits.map((x) => x.mensaje.split('\n')[0])).toEqual([
      'feat: andrés diseña los datos de la corrida 1', 'test: agregar la prueba de la corrida 1', 'feat: implementar la corrida 1',
    ]);
    expect(llamadasDe(s, 'datos')[0]!.personajeId).toBe('andres');
  });

  it('si Andrés no necesita cambiar datos, su paso termina sin commit y la corrida sigue', async () => {
    const s = montar({ contenedor: ROJO_VERDE(), carril: CON_OPCIONALES, guion: {
      brief: conRuta('aj-datos'), datos: () => { s.copias.cambios = []; return JSON.stringify({ resumen: 'No hace falta tocar la base de datos.' }); },
    } });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(corrida(s).registro![1]).toMatchObject({ agenteId: 'andres', resultado: 'ok' });
    expect(s.copias.commits.map((x) => x.mensaje.split('\n')[0])).toEqual(['test: agregar la prueba de la corrida 1', 'feat: implementar la corrida 1']);
  });
});

describe('el PR de Luisa', () => {
  it('con spec, diseño y plan largos, el PR cabe en el límite de GitHub y conserva sus secciones', async () => {
    const largo = (titulo: string) => `## ${titulo}\n${'texto largo. '.repeat(2_200)}`;
    const s = montarNF({ guion: {
      spec: () => JSON.stringify({ spec: largo('Objetivo'), especialista: 'camila', resumen: 'Spec larga.' }),
      diseno: () => JSON.stringify({ diseno: largo('Pantallas'), pantallas: [], resumen: 'Diseño largo.' }),
      plan: () => JSON.stringify({ plan: largo('Plan'), especialistas: ['camila'], resumen: 'Plan largo.' }),
    } });
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    const cuerpo = s.prs!.creados[0]!.cuerpo;
    expect(cuerpo.length).toBeLessThan(65_536);
    for (const t of ['## Spec', '## Diseño', '## Plan técnico', '## Pasos de la corrida']) expect(cuerpo).toContain(t);
  });

  it('si GitHub no deja abrir el PR, el reintento usa lo que Luisa ya escribió sin llamarla de nuevo', async () => {
    const prs = new PrsFalsos();
    prs.fallasCrear = [new Error('No se pudo abrir el PR (GitHub respondió 502): sin detalle')];
    const s = montar({ contenedor: ROJO_VERDE(), prs });
    s.carriles.recibir(pedido);
    await s.carriles.esperar();
    expect(prs.intentosCrear).toBe(2);
    expect(llamadasDe(s, 'pr')).toHaveLength(1);
    expect(prs.creados[0].titulo).toBe('feat(carrito): mostrar el envío gratis');
    expect(corrida(s)).toMatchObject({ estado: 'esperando_aprobacion', prNumero: 8 });
    expect(corrida(s).prBorrador).toBeUndefined();
    expect(corrida(s).registro!.filter((r) => r.pasoId === 'aj-pr').map((r) => r.resultado)).toEqual(['fallo', 'ok']);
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

describe('carpeta local de Johan', () => {
  const RUTA = 'C:\\Users\\Johan\\proyectos\\tienda-local';
  /** Una corrida de Ajuste sobre la carpeta local, sin token de agentes, hasta la rama entregada. */
  async function hastaLaRama() {
    const s = montar({ contenedor: ROJO_VERDE(), prs: null });
    const { repo } = await s.carriles.agregarCarpetaLocal(RUTA);
    s.carriles.recibir({ ...pedido, repo });
    await s.carriles.esperar();
    return { s, repo };
  }

  it('registra la carpeta con su nombre, sin repetirlo, y explica por qué una carpeta no sirve', async () => {
    const s = montar();
    expect(await s.carriles.agregarCarpetaLocal(RUTA)).toEqual({ repo: 'local:tienda-local', ruta: RUTA });
    expect(await s.carriles.agregarCarpetaLocal(RUTA)).toEqual({ repo: 'local:tienda-local', ruta: RUTA });
    expect(await s.carriles.agregarCarpetaLocal('D:\\otra\\tienda-local')).toEqual({ repo: 'local:tienda-local-2', ruta: 'D:\\otra\\tienda-local' });
    expect(s.carriles.carpetasLocales()).toEqual([{ repo: 'local:tienda-local', ruta: RUTA }, { repo: 'local:tienda-local-2', ruta: 'D:\\otra\\tienda-local' }]);
    s.copias.rechazoLocal = 'El repositorio no tiene la rama develop.';
    await expect(s.carriles.agregarCarpetaLocal('C:\\sin-develop')).rejects.toThrow(/no tiene la rama develop/);
    expect(() => s.carriles.recibir({ ...pedido, repo: 'local:no-registrada' })).toThrow(/no está en el seguimiento/);
  });

  it('la corrida entrega la rama en la carpeta, sin PR, y la tarjeta pide fusionarla con git', async () => {
    const { s } = await hastaLaRama();
    const c = corrida(s);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', pasoActual: 6, repo: 'local:tienda-local', ramaLocal: { rama: c.rama, sha: 's2' } });
    expect(c.prUrl).toBeUndefined();
    expect(s.copias.entregadas).toEqual([{ carpeta: c.carpeta, rama: c.rama }]);
    expect(s.copias.subidas).toEqual([]);
    const d = s.almacen.decisiones.find((x) => x.tipo === 'revisar_pr')!;
    expect(d).toMatchObject({ corridaId: c.id, estado: 'pendiente', opciones: [{ id: 'descartar', texto: 'Descartar', accion: 'cancelar_corrida' }] });
    expect(d.titulo).toMatch(/Revisar la rama local de la corrida #1/);
    expect(d.contexto).toContain(c.rama!);
    expect(d.contexto).toContain(RUTA);
    s.carriles.bombear();
    expect(corrida(s).estado).toBe('esperando_aprobacion');
  });

  it('cuando Johan fusiona la rama en develop la corrida termina; si la borra, queda cancelada', async () => {
    const { s } = await hastaLaRama();
    await s.carriles.revisarRamasLocales();
    expect(corrida(s).estado).toBe('esperando_aprobacion');

    s.copias.estadoLocal = 'fusionada';
    await s.carriles.revisarRamasLocales();
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s)).toMatchObject({ estado: 'terminada', limpia: true });
    expect(s.copias.proyectos).toEqual(['local:tienda-local']);
    expect(s.almacen.decisiones.find((x) => x.tipo === 'revisar_pr')).toMatchObject({ estado: 'cerrada', resultado: expect.stringMatching(/fusionaste/i) });
    expect(s.copias.ramasLocalesBorradas).toEqual([]);

    const otra = await hastaLaRama();
    otra.s.copias.estadoLocal = 'borrada';
    await otra.s.carriles.revisarRamasLocales();
    expect(corrida(otra.s).estado).toBe('cancelada');
    expect(otra.s.almacen.decisiones.find((x) => x.tipo === 'revisar_pr')).toMatchObject({ estado: 'cerrada' });
  });

  it('Descartar cancela la corrida y borra solo la rama que entregó', async () => {
    const { s, repo } = await hastaLaRama();
    const d = s.almacen.decisiones.find((x) => x.tipo === 'revisar_pr')!;
    expect(await s.despachar(d.id, 'descartar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s).estado).toBe('cancelada');
    expect(s.copias.ramasLocalesBorradas).toEqual([{ repo, rama: corrida(s).rama }]);
  });
});

describe('importar un ZIP', () => {
  const ZIP = new Uint8Array([80, 75, 3, 4]);
  /** Sube el ZIP y pide algo sobre el repositorio vacío; la corrida llega hasta el PR de importación. */
  async function hastaLaImportacion(s = montar({ contenedor: ROJO_VERDE() })) {
    const zip = await s.carriles.subirZip('mi-app.zip', ZIP);
    s.carriles.recibir({ ...pedido, zip });
    await s.carriles.esperar();
    return s;
  }
  const prImportacion = (_s: ReturnType<typeof montar>, estado: PullRequest['estado']): PullRequest =>
    ({ numero: 8, titulo: 't', repo: 'JohanTaborda/tienda', url: 'u', rama: 'feature/corrida-1-importar', corridaId: 'c-1', estado, ci: 'sin_ci', abierto: 'x' });

  it('abre el PR de importación sin secretos ni dependencias y espera; al fusionarlo, la corrida sigue con el brief', async () => {
    const s = await hastaLaImportacion();
    const c = corrida(s);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', pasoActual: 0, importacion: { prNumero: 8, rama: 'feature/corrida-1-importar' } });
    expect(c.motivoEspera).toMatch(/fusiones la importación \(PR #8\)/);
    expect(s.importador.extraidos[0]!.plan.incluir).toEqual([{ nombre: 'mi-app/package.json', destino: 'package.json' }]);
    expect(s.copias.ramas.at(-1)).toEqual({ carpeta: c.carpeta, rama: 'feature/corrida-1-importar' });
    expect(s.copias.subidas).toEqual([{ carpeta: c.carpeta, rama: 'feature/corrida-1-importar' }]);
    expect(s.prs!.creados[0]).toMatchObject({ repo: 'JohanTaborda/tienda', base: 'develop', titulo: 'chore: importar proyecto desde mi-app.zip' });
    expect(s.prs!.creados[0]!.cuerpo).toMatch(/`\.env`: archivo de entorno con secretos/);
    expect(s.ia.llamadas).toHaveLength(0);
    s.carriles.bombear();
    expect(corrida(s).estado).toBe('esperando_aprobacion');

    s.carriles.alCambiarPrs([prImportacion(s, 'abierto')]);
    expect(corrida(s).estado).toBe('esperando_aprobacion');
    s.carriles.alCambiarPrs([prImportacion(s, 'fusionado')]);
    await new Promise((r) => setTimeout(r, 0));
    await s.carriles.esperar();
    expect(s.copias.borradas).toContain(c.carpeta);
    expect(corrida(s)).toMatchObject({ importada: true, estado: 'esperando_aprobacion', pasoActual: 6 });
    expect(s.almacen.consumo.map((x) => x.uso)[0]).toBe('brief');
    expect(s.importador.extraidos).toHaveLength(1);
  });

  it('cerrar el PR de importación sin fusionarlo cancela la corrida', async () => {
    const s = await hastaLaImportacion();
    s.carriles.alCambiarPrs([prImportacion(s, 'cerrado')]);
    await new Promise((r) => setTimeout(r, 0));
    expect(corrida(s).estado).toBe('cancelada');
    expect(s.prs!.ramasBorradas).toEqual(['feature/corrida-1-importar']);
  });

  it('un repositorio que no está vacío no recibe el ZIP: la corrida falla con el motivo', async () => {
    const s = montar();
    s.importador.raizArchivos = ['README.md', 'src'];
    await hastaLaImportacion(s);
    expect(corrida(s)).toMatchObject({ estado: 'fallida', error: expect.stringMatching(/no está vacío/) });
    expect(s.prs!.creados).toEqual([]);
  });

  it('se rechaza un ZIP inseguro, uno que no es .zip, uno sin repositorio de GitHub o sin token de agentes', async () => {
    const s = montar();
    s.importador.enlaces = ['mi-app/enlace'];
    await expect(s.carriles.subirZip('mi-app.zip', ZIP)).rejects.toThrow(/enlaces simbólicos/);
    await expect(s.carriles.subirZip('mi-app.rar', ZIP)).rejects.toThrow(/no es un \.zip/);
    s.importador.enlaces = [];
    const zip = await s.carriles.subirZip('mi-app.zip', ZIP);
    expect(zip).toMatchObject({ nombre: 'mi-app.zip', tipo: 'application/zip', tamano: 4 });
    const { repo } = await s.carriles.agregarCarpetaLocal('C:/proyectos/local');
    expect(() => s.carriles.recibir({ ...pedido, repo, zip })).toThrow(/repositorio de GitHub vacío/);
    const sinToken = montar({ prs: null });
    const otro = await sinToken.carriles.subirZip('mi-app.zip', ZIP);
    expect(() => sinToken.carriles.recibir({ ...pedido, zip: otro })).toThrow(/GITHUB_TOKEN_AGENTES/);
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

const NUEVA: Carril = {
  id: 'nueva_funcion', nombre: 'Nueva función', topeSemanal: 3, maxOpcionales: 2, maxTokensCorrida: 1_200_000, pasos: [
    paso('nf-brief', 'gerencia', 'juan', ['Read', 'Grep', 'Glob']),
    paso('nf-demanda', 'revops', 'jimena', ['Read'], { obligatorio: false, cuando: 'Se quita solo si…', activo: false }),
    paso('nf-spec', 'producto', 'tiffanni', ['Read', 'Write']),
    paso('nf-diseno', 'producto', 'carolina', ['Read']),
    paso('nf-aprob-spec', 'gerencia', 'johan'),
    paso('nf-pruebas', 'qa', 'brayan', ['Read', 'Write', 'Bash']),
    paso('nf-plan', 'desarrollo', 'asley', ['Read']),
    paso('nf-datos', 'desarrollo', 'andres', ['Read', 'Write', 'Bash'], { obligatorio: false, cuando: 'Se quita si el plan…' }),
    paso('nf-backend', 'desarrollo', 'johnatan', ['Read', 'Write', 'Bash']),
    paso('nf-frontend', 'desarrollo', 'camila', ['Read', 'Write', 'Bash']),
    paso('nf-revision', 'desarrollo', 'asley', ['Read']),
    paso('nf-suite', 'qa', 'brayan', ['Read', 'Bash']),
    paso('nf-seguridad', 'devsecops', 'samuel', ['Read', 'Bash']),
    paso('nf-pr', 'devsecops', 'luisa', ['Read', 'Bash']),
    paso('nf-fusion', 'gerencia', 'johan'),
  ],
};
const BRIEF_NF = () => BRIEF().replace('"carrilId":"ajuste"', '"carrilId":"nueva_funcion"');
const pedidoNF = { texto: 'Agregar una página de detalle de producto', modo: 'nuevo' as const, repo: 'JohanTaborda/tienda', revisar: false };
/** Las pruebas de aceptación fallan (rojo) y luego todo pasa. */
function montarNF(o: Parameters<typeof montar>[0] = {}) {
  const s = montar({ contenedor: ROJO_VERDE(), carril: NUEVA, ...o, guion: { brief: BRIEF_NF, ...o.guion } });
  s.copias.cambios = [];
  return s;
}
const tarjeta = (s: ReturnType<typeof montar>, tipo: string) => s.almacen.decisiones.find((d) => d.tipo === tipo && d.estado === 'pendiente');

describe('carril Nueva función de punta a punta', () => {
  it('spec y diseño con Stitch, Johan aprueba, pruebas de Brayan, el plan elige a Camila y termina en el PR', async () => {
    const s = montarNF();
    // Camila implementa: cambia el código, no las pruebas de Brayan.
    s.ia.responder = ((orig) => async (l, f) => {
      if (l.sistema.includes(INSTRUCCIONES['impl-codigo'])) s.copias.cambios = ['src/detalle.ts'];
      return orig(l, f);
    })(s.ia.responder.bind(s.ia));
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();

    // Carolina generó la pantalla en el proyecto de la corrida; la fábrica guardó la imagen.
    const c1 = corrida(s);
    expect(c1).toMatchObject({ estado: 'esperando_aprobacion', stitchProyecto: 'projects/100', pantallas: [{ titulo: 'Detalle del producto', archivo: 'pantalla-1.png', pantalla: 'projects/100/screens/a1' }] });
    expect(s.stitch!.proyectos).toEqual(['JT Factory · corrida #1']);
    expect(s.archivos.archivos.has(`${c1.id}/pantalla-1.png`)).toBe(true);
    const diseno = llamadasDe(s, 'diseno')[0];
    expect(diseno.herramientas?.permitidas).toEqual(expect.arrayContaining(['mcp__stitch__generate_screen_from_text', 'mcp__stitch__get_screen']));
    expect(diseno.herramientas?.permitidas).not.toContain('mcp__stitch__delete_project');
    expect(diseno.herramientas?.mcp?.stitch.url).toBe('https://stitch.ejemplo/mcp');
    expect(diseno.mensaje).toContain('projects/100');
    // Nadie escribe pruebas antes de que Johan apruebe la spec.
    expect(llamadasDe(s, 'pruebas')).toHaveLength(0);
    const aprobar = tarjeta(s, 'aprobar_spec')!;
    expect(aprobar.opciones.map((x) => x.accion)).toEqual(['aprobar_paso', 'pedir_cambios', 'cancelar_corrida']);

    expect(await s.despachar(aprobar.id, 'aprobar')).toEqual({ ok: true });
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', prNumero: 8, especialistas: ['camila'], commitPrueba: 's2', archivosPrueba: ['src/detalle.test.ts'] });
    // Andrés y Johnatan no trabajan: el plan solo pide frontend.
    const registro = c.registro!.map((r) => `${r.pasoId}:${r.resultado}`);
    expect(registro).toEqual(['nf-spec:ok', 'nf-diseno:ok', 'nf-pruebas:ok', 'nf-plan:ok', 'nf-datos:omitido', 'nf-backend:omitido', 'nf-frontend:ok', 'nf-revision:ok', 'nf-suite:ok', 'nf-seguridad:ok', 'nf-pr:ok']);
    expect(s.copias.commits.map((x) => x.mensaje.split('\n')[0])).toEqual([
      'docs(diseno): guardar el diseño de la corrida 1', 'test: agregar las pruebas de aceptación de la corrida 1', 'feat: camila implementa su parte de la corrida 1',
    ]);
    // El diseño aprobado queda junto al código: diseno.md (con la spec) y la pantalla en PNG.
    const escritos = s.archivos.escritos.map((x) => x.ruta);
    expect(escritos).toHaveLength(2);
    expect(escritos[0]).toMatch(/^docs\/diseno\/corrida-1-[a-z0-9-]+\/diseno\.md$/);
    expect(escritos[1]).toBe(escritos[0].replace('diseno.md', 'pantalla-1.png'));
    const md = new TextDecoder().decode(s.archivos.escritos[0].datos);
    expect(md).toContain('## Spec');
    expect(md).toContain('![Detalle del producto](pantalla-1.png)');
    expect(new TextDecoder().decode(s.archivos.escritos[1].datos)).toBe('png de projects/100/screens/a1');
    expect(c.disenoEnRepo).toBeTruthy();
    // Camila recibe el diseño y las pantallas como referencia, fuera de los commits.
    const camila = llamadasDe(s, 'impl-codigo')[0];
    expect(camila.personajeId).toBe('camila');
    expect(camila.mensaje).toContain('.fabrica/diseno/pantalla-1.png');
    expect(s.archivos.copias).toHaveLength(1);
    // Samuel revisa con Opus y el PR lleva la spec, el diseño y el plan.
    expect(llamadasDe(s, 'seguridad')[0].modelo.modelo).toBe('claude-opus-5-5');
    expect(s.prs!.creados[0].cuerpo).toMatch(/## Diseño[\s\S]*Detalle del producto[\s\S]*## Plan técnico/);
  });

  it('Pedir cambios devuelve la corrida a la spec con la instrucción de Johan; sin instrucción no se puede', async () => {
    const s = montarNF();
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    const d = tarjeta(s, 'aprobar_spec')!;
    expect(await s.despachar(d.id, 'cambios')).toMatchObject({ ok: false, codigo: 'fallo' });
    expect(await s.despachar(d.id, 'cambios', 'Agrega la talla del producto.')).toEqual({ ok: true });
    await s.carriles.esperar();
    expect(llamadasDe(s, 'spec')).toHaveLength(2);
    expect(llamadasDe(s, 'spec')[1].mensaje).toContain('Agrega la talla del producto.');
    expect(llamadasDe(s, 'diseno')[1].mensaje).toContain('Agrega la talla del producto.');
    // El proyecto de Stitch se reutiliza y llega una tarjeta nueva para aprobar.
    expect(s.stitch!.proyectos).toHaveLength(1);
    expect(s.almacen.decisiones.filter((x) => x.tipo === 'aprobar_spec').map((x) => x.estado).sort()).toEqual(['pendiente', 'resuelta']);
    // Ningún borrador entra al repositorio: el diseño se guarda una vez, el que Johan aprueba.
    expect(s.archivos.escritos).toEqual([]);
    expect(await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar')).toEqual({ ok: true });
    await s.carriles.esperar();
    expect(s.copias.commits.filter((x) => x.mensaje.startsWith('docs(diseno):'))).toHaveLength(1);
  });

  it('Carolina genera todas las pantallas que pida la spec, sin tope', async () => {
    const seis = Array.from({ length: 6 }, (_, i) => ({ titulo: `Pantalla ${i + 1}`, pantalla: `projects/100/screens/p${i + 1}` }));
    const s = montarNF({ guion: { diseno: () => JSON.stringify({ diseno: '## Pantallas\nUna aplicación completa con seis vistas distintas.', pantallas: seis, resumen: 'Seis pantallas.' }) } });
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    expect(corrida(s).pantallas!.map((p) => p.archivo)).toEqual(['pantalla-1.png', 'pantalla-2.png', 'pantalla-3.png', 'pantalla-4.png', 'pantalla-5.png', 'pantalla-6.png']);
    expect(s.stitch!.descargas).toHaveLength(6);
    expect(llamadasDe(s, 'diseno')[0].mensaje).not.toMatch(/como máximo/);
  });

  it('si Stitch falla, el diseño sigue solo en texto y la corrida no se detiene', async () => {
    const stitch = new StitchFalso();
    stitch.fallaCrear = new Error('sin cuota');
    const s = montarNF({ stitch });
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    expect(corrida(s)).toMatchObject({ estado: 'esperando_aprobacion', pantallas: [] });
    expect(llamadasDe(s, 'diseno')[0].herramientas?.permitidas).toEqual(['Read', 'Grep', 'Glob']);
    expect(corrida(s).registro!.find((r) => r.pasoId === 'nf-diseno')!.resumen).toMatch(/Stitch no respondió/);
    expect(tarjeta(s, 'aprobar_spec')).toBeDefined();
  });

  it('en un proyecto sin comando de pruebas, Brayan prepara lo mínimo para correrlas, en su propio commit antes de las pruebas', async () => {
    const s = montarNF({ guion: { pruebas: () => {
      s.copias.cambios = ['package.json', 'package-lock.json', 'fabrica.json', 'vitest.config.ts', 'tests/landing.test.ts'];
      s.copias.archivos = { packageJson: '{"scripts":{"test":"vitest run"}}', bloqueos: ['package-lock.json'] };
      return JSON.stringify({ resumen: 'Pruebas de la landing.' });
    } } });
    s.copias.archivos = { bloqueos: [] };
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    const c = corrida(s);
    expect(llamadasDe(s, 'pruebas')[0]!.mensaje).toContain('<preparar_proyecto>');
    expect(c.registro!.find((r) => r.pasoId === 'nf-pruebas')).toMatchObject({ resultado: 'ok' });
    expect(c.archivosPrueba).toEqual(['tests/landing.test.ts']);
    const mensajes = s.copias.commits.map((x) => x.mensaje.split('\n')[0]);
    const prep = mensajes.indexOf('build: preparar el proyecto para las pruebas');
    expect(prep).toBeGreaterThanOrEqual(0);
    expect(mensajes[prep + 1]).toBe('test: agregar las pruebas de aceptación de la corrida 1');
    expect(c.commitPrueba).toBe(s.copias.commits[prep + 1]!.sha);
  });

  it('si Brayan no deja con qué correr las pruebas, el intento falla con lo que falta, se deshace y el siguiente intento lo ve', async () => {
    let intentos = 0;
    const s = montarNF({ guion: { pruebas: () => {
      if (++intentos === 1) { s.copias.cambios = ['tests/landing.test.ts']; return JSON.stringify({ resumen: 'Solo las pruebas.' }); }
      s.copias.cambios = ['package.json', 'package-lock.json', 'tests/landing.test.ts'];
      s.copias.archivos = { packageJson: '{"scripts":{"test":"vitest run"}}', bloqueos: ['package-lock.json'] };
      return JSON.stringify({ resumen: 'Preparé el proyecto y las pruebas.' });
    } } });
    s.copias.archivos = { bloqueos: [] };
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    const descartesAntes = s.copias.descartes;
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    const intentosPruebas = corrida(s).registro!.filter((r) => r.pasoId === 'nf-pruebas');
    expect(intentosPruebas.map((r) => r.resultado)).toEqual(['fallo', 'ok']);
    expect(intentosPruebas[0]!.resumen).toMatch(/package\.json con el script "test"/);
    expect(s.copias.descartes).toBeGreaterThan(descartesAntes);
    expect(llamadasDe(s, 'pruebas')[1]!.mensaje).toMatch(/<intento_anterior>[\s\S]*package\.json con el script "test"/);
  });

  it('en un proyecto sin comando de pruebas, Brayan tampoco puede escribir código de la app', async () => {
    const s = montarNF({ guion: { pruebas: () => { s.copias.cambios = ['package.json', 'src/main.ts', 'tests/landing.test.ts']; return JSON.stringify({ resumen: 'x' }); } } });
    s.copias.archivos = { bloqueos: [] };
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    expect(corrida(s).commitPrueba).toBeUndefined();
    expect(corrida(s).registro!.find((r) => r.pasoId === 'nf-pruebas')!.resumen).toMatch(/no son pruebas \(src\/main\.ts\)/);
  });

  it('si el proyecto ya tiene comando de pruebas, el paso de Brayan sigue siendo solo de pruebas', async () => {
    const s = montarNF({ guion: { pruebas: () => { s.copias.cambios = ['package.json', 'src/detalle.test.ts']; return JSON.stringify({ resumen: 'x' }); } } });
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    expect(llamadasDe(s, 'pruebas')[0]!.mensaje).not.toContain('<preparar_proyecto>');
    expect(corrida(s).registro!.find((r) => r.pasoId === 'nf-pruebas')!.resumen).toMatch(/no son pruebas \(package\.json\)/);
  });

  it('Brayan solo escribe pruebas: si toca código, su paso se rechaza', async () => {
    const s = montarNF({ guion: { pruebas: () => { s.copias.cambios = ['src/detalle.test.ts', 'src/detalle.ts']; return JSON.stringify({ resumen: 'x' }); } } });
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    expect(corrida(s).commitPrueba).toBeUndefined();
    expect(corrida(s).registro!.filter((r) => r.pasoId === 'nf-pruebas').map((r) => r.resultado)).toContain('fallo');
    expect(corrida(s).registro!.find((r) => r.pasoId === 'nf-pruebas')!.resumen).toMatch(/no son pruebas/);
  });

  it('con dos especialistas, el primero no necesita la suite en verde; el último sí', async () => {
    const s = montarNF({ guion: { plan: () => JSON.stringify({ plan: '## Plan\nBackend (la API del producto) y frontend (la vista de detalle).', especialistas: ['camila', 'johnatan'], resumen: 'Plan completo.' }) } });
    // Rojo de las pruebas de Brayan; Johnatan deja la suite en rojo (aún falta Camila); Camila la deja en verde.
    s.contenedor.resultados = [{ codigo: 1, salida: 'rojo' }, { codigo: 1, salida: 'falta el frontend' }];
    s.ia.responder = ((orig) => async (l, f) => {
      if (l.sistema.includes(INSTRUCCIONES['impl-codigo'])) s.copias.cambios = [l.personajeId === 'camila' ? 'src/detalle.ts' : 'server/producto.ts'];
      return orig(l, f);
    })(s.ia.responder.bind(s.ia));
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c.especialistas).toEqual(['johnatan', 'camila']);
    expect(llamadasDe(s, 'impl-codigo').map((l) => l.personajeId)).toEqual(['johnatan', 'camila']);
    expect(llamadasDe(s, 'impl-codigo')[0].mensaje).toMatch(/Después trabaja Camila/);
    expect(llamadasDe(s, 'impl-codigo')[1].mensaje).toMatch(/Eres el último del plan/);
    expect(c.registro!.find((r) => r.pasoId === 'nf-backend')!.resumen).toMatch(/aún no pasa completa/);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', prNumero: 8 });
  });

  it('un hallazgo de Samuel devuelve la corrida a la última implementación del plan', async () => {
    let revisiones = 0;
    const s = montarNF({ guion: { seguridad: () => JSON.stringify(++revisiones === 1 ? { aprobado: false, hallazgos: 'El id del producto no se valida.', resumen: 'Un hallazgo.' } : { aprobado: true, hallazgos: '', resumen: 'Sin hallazgos.' }) } });
    s.ia.responder = ((orig) => async (l, f) => {
      if (l.sistema.includes(INSTRUCCIONES['impl-codigo'])) s.copias.cambios = ['src/detalle.ts'];
      return orig(l, f);
    })(s.ia.responder.bind(s.ia));
    s.carriles.recibir(pedidoNF);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    const camila = llamadasDe(s, 'impl-codigo');
    expect(camila).toHaveLength(2);
    expect(camila[1].mensaje).toContain('El id del producto no se valida.');
    expect(corrida(s)).toMatchObject({ estado: 'esperando_aprobacion', prNumero: 8, vueltas: 1 });
  });

  it('los carriles en pausa no se pueden pedir y Nueva función exige un repositorio', () => {
    const s = montar({ carril: { ...NUEVA, activo: false } });
    expect(() => s.carriles.recibir(pedidoNF)).toThrow(/está en pausa/);
    const t = montar({ carril: NUEVA });
    expect(() => t.carriles.recibir({ ...pedidoNF, repo: undefined })).toThrow(/Elige el repositorio/);
  });
});

const CORRECCION: Carril = {
  id: 'correccion', nombre: 'Corrección', topeSemanal: 5, maxOpcionales: 2, maxTokensCorrida: 600_000, pasos: [
    paso('co-brief', 'gerencia', 'juan', ['Read', 'Grep', 'Glob']),
    paso('co-hallazgo', 'auditoria', 'martin', ['Read', 'Grep', 'Glob']),
    paso('co-aprob', 'gerencia', 'johan'),
    paso('co-prueba', 'qa', 'brayan', ['Read', 'Write', 'Bash']),
    paso('co-datos', 'desarrollo', 'andres', ['Read', 'Write', 'Bash'], { obligatorio: false, cuando: 'Sumar cuando toca la base de datos' }),
    paso('co-fix', 'desarrollo', 'johnatan', ['Read', 'Write', 'Bash']),
    paso('co-suite', 'qa', 'brayan', ['Read', 'Bash']),
    paso('co-pr', 'devsecops', 'luisa', ['Read', 'Bash']),
    paso('co-fusion', 'gerencia', 'johan'),
  ],
};
const BRIEF_CO = () => BRIEF().replace('"carrilId":"ajuste"', '"carrilId":"correccion"').replace('"areaId":"producto"', '"areaId":"auditoria"');
const pedidoCO = { texto: 'El contador del carrito no cambia cuando lo vacío', modo: 'ajuste' as const, carrilId: 'correccion' as const, repo: 'JohanTaborda/tienda', revisar: false };
/** La prueba de Brayan falla (reproduce el error) y luego todo pasa. */
function montarCO(o: Parameters<typeof montar>[0] = {}) {
  const s = montar({ contenedor: ROJO_VERDE(), carril: CORRECCION, ...o, guion: { brief: BRIEF_CO, ...o.guion } });
  s.copias.cambios = [];
  s.ia.responder = ((orig) => async (l, f) => {
    if (l.sistema.includes(INSTRUCCIONES['impl-codigo'])) s.copias.cambios = ['src/main.ts'];
    return orig(l, f);
  })(s.ia.responder.bind(s.ia));
  return s;
}

describe('Corrección desde un hallazgo de Auditoría', () => {
  const hallazgo = (extra: Partial<Hallazgo> = {}): Hallazgo => ({
    id: 'h-1', origen: 'auditoria', severidad: 'alta', titulo: 'El contador no se actualiza al vaciar', especialista: 'camila',
    detalle: '## Qué pasa\nEl contador del carrito sigue en 3 después de vaciarlo.\n## Evidencia\nsrc/contador.ts:12', repo: 'JohanTaborda/tienda', archivo: 'src/contador.ts', linea: 12, estado: 'nuevo', fecha: '2026-12-15T09:00', ...extra,
  });
  const montarH = (h = hallazgo()) => {
    const s = montarCO();
    const d = decisionDeHallazgo(h, 'd-h', '2026-12-15T09:00');
    s.almacen.guardar({ hallazgos: [h], decisiones: [d] });
    return s;
  };

  it('Aprobar corrección arranca en la prueba de Brayan, con lo que documentó Martín, y termina en un PR', async () => {
    const s = montarH();
    expect(await s.despachar('d-h', 'corregir')).toEqual({ ok: true });
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c).toMatchObject({ carrilId: 'correccion', hallazgoId: 'h-1', especialista: 'camila', repo: 'JohanTaborda/tienda', prNumero: 8 });
    // Sin brief, sin documentar de nuevo y sin otra aprobación: Johan ya aprobó el hallazgo.
    expect(c.registro!.map((r) => r.pasoId)).toEqual(['co-prueba', 'co-fix', 'co-suite', 'co-pr']);
    expect(llamadasDe(s, 'hallazgo')).toHaveLength(0);
    expect(s.ia.llamadas.filter((l) => l.uso === 'brief')).toHaveLength(0);
    expect(llamadasDe(s, 'prueba-error')[0]!.mensaje).toContain('El contador del carrito sigue en 3');
    const p = s.almacen.leerPeticion(c.peticionId!)!;
    expect(p).toMatchObject({ carrilId: 'correccion', repo: 'JohanTaborda/tienda', texto: 'Corregir: El contador no se actualiza al vaciar' });
    expect(s.almacen.leerHallazgos()[0]).toMatchObject({ estado: 'aprobado', corridaId: c.id });
    expect(s.almacen.decisiones.find((d) => d.id === 'd-h')).toMatchObject({ estado: 'resuelta', resultado: expect.stringMatching(/corrida #1/) });
    expect(s.publicador.ultimo('hallazgo.actualizado')?.hallazgo).toMatchObject({ estado: 'aprobado' });

    // Al fusionar el PR, el hallazgo queda corregido.
    s.carriles.alCambiarPrs([{ numero: 8, titulo: 't', repo: 'JohanTaborda/tienda', url: c.prUrl!, rama: c.rama!, corridaId: c.id, estado: 'fusionado', ci: 'verde', abierto: 'x' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.almacen.leerHallazgos()[0]).toMatchObject({ estado: 'corregido', motivoCierre: expect.stringMatching(/PR #8/) });
  });

  it('si la corrida se cancela, el hallazgo vuelve a la bandeja', async () => {
    const s = montarH();
    await s.despachar('d-h', 'corregir');
    await s.carriles.esperar();
    const c = corrida(s);
    s.carriles.alCambiarPrs([{ numero: 8, titulo: 't', repo: 'JohanTaborda/tienda', url: c.prUrl!, rama: c.rama!, corridaId: c.id, estado: 'cerrado', ci: 'verde', abierto: 'x' }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(s.almacen.leerHallazgos()[0]).toMatchObject({ estado: 'nuevo' });
    expect(s.almacen.leerHallazgos()[0]!.corridaId).toBeUndefined();
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'hallazgo' && d.estado === 'pendiente')).toHaveLength(1);
  });

  it('si Johan cancela la corrida desde la bandeja, el hallazgo también vuelve', async () => {
    const s = montarH();
    await s.despachar('d-h', 'corregir');
    await s.carriles.esperar();
    const c = corrida(s);
    s.almacen.guardar({ decisiones: [{ id: 'd-x', tipo: 'reintentos_agotados', titulo: 'x', contexto: 'x', areaOrigenId: 'qa', corridaId: c.id, prioridad: 'alta', estado: 'pendiente', creada: '2026-12-16T10:00',
      opciones: [{ id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' }] }] });
    expect(await s.despachar('d-x', 'cancelar')).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(s.almacen.leerHallazgos()[0]).toMatchObject({ estado: 'nuevo' });
    expect(s.almacen.decisiones.filter((d) => d.tipo === 'hallazgo' && d.estado === 'pendiente')).toHaveLength(1);
  });

  it('Descartar cierra el hallazgo con el motivo; un repositorio fuera del seguimiento no arranca nada', async () => {
    const s = montarH();
    expect(await s.despachar('d-h', 'descartar', 'Es intencional.')).toEqual({ ok: true });
    expect(s.almacen.leerHallazgos()[0]).toMatchObject({ estado: 'descartado', motivoCierre: 'Es intencional.' });
    expect(s.almacen.corridas).toHaveLength(0);

    const t = montarH(hallazgo({ repo: 'JohanTaborda/otro' }));
    expect(await t.despachar('d-h', 'corregir')).toMatchObject({ ok: false, codigo: 'fallo', mensaje: expect.stringMatching(/no está en el seguimiento/) });
    expect(t.almacen.leerHallazgos()[0]!.estado).toBe('nuevo');
  });
});

describe('carril Corrección de punta a punta', () => {
  it('Martín documenta el error, Johan aprueba, Brayan lo reproduce, Camila lo corrige y Luisa abre el PR en bugfix/', async () => {
    const s = montarCO();
    s.carriles.recibir(pedidoCO);
    await s.carriles.esperar();

    // Martín documenta solo leyendo; nadie escribe pruebas antes de que Johan apruebe.
    const martin = llamadasDe(s, 'hallazgo');
    expect(martin).toHaveLength(1);
    expect(martin[0].personajeId).toBe('martin');
    expect(martin[0].herramientas?.permitidas).toEqual(['Read', 'Grep', 'Glob']);
    expect(llamadasDe(s, 'prueba-error')).toHaveLength(0);
    expect(corrida(s)).toMatchObject({ estado: 'esperando_aprobacion', especialista: 'camila', rama: expect.stringMatching(/^bugfix\/corrida-1-/) });
    const aprobar = tarjeta(s, 'aprobar_spec')!;
    expect(aprobar).toMatchObject({ areaOrigenId: 'auditoria' });
    expect(aprobar.titulo).toMatch(/^Aprobar la corrección de la corrida #1/);
    expect(aprobar.contexto).toMatch(/Martín documentó el error[\s\S]*Lo corrige: Camila/);
    expect(aprobar.opciones.map((x) => x.accion)).toEqual(['aprobar_paso', 'pedir_cambios', 'cancelar_corrida']);

    expect(await s.despachar(aprobar.id, 'aprobar')).toEqual({ ok: true });
    await s.carriles.esperar();
    const c = corrida(s);
    expect(c.registro!.map((r) => `${r.pasoId}:${r.resultado}`)).toEqual(['co-hallazgo:ok', 'co-prueba:ok', 'co-fix:ok', 'co-suite:ok', 'co-pr:ok']);
    expect(c).toMatchObject({ estado: 'esperando_aprobacion', prNumero: 8, commitPrueba: 's1', archivosPrueba: ['src/contador.test.ts'] });
    // La prueba que reproduce el error va primero; Camila no escribe otra, solo corrige.
    expect(s.copias.commits.map((x) => x.mensaje.split('\n')[0])).toEqual(['test: reproducir el error de la corrida 1', 'fix: implementar la corrida 1']);
    expect(llamadasDe(s, 'prueba-error')[0].personajeId).toBe('brayan');
    expect(llamadasDe(s, 'impl-prueba')).toHaveLength(0);
    expect(llamadasDe(s, 'impl-codigo')[0].personajeId).toBe('camila');
    expect(s.prs!.creados[0]).toMatchObject({ rama: expect.stringMatching(/^bugfix\//), base: 'develop', titulo: expect.stringMatching(/^(fix|feat)/) });
    expect(s.prs!.creados[0].cuerpo).toMatch(/## Error documentado\n\n## Qué pasa/);
  });

  it('si la prueba de Brayan ya pasa, no reproduce el error y su paso se rechaza', async () => {
    const s = montarCO({ contenedor: new ContenedorFalso() });
    s.carriles.recibir(pedidoCO);
    await s.carriles.esperar();
    await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'aprobar');
    await s.carriles.esperar();
    expect(corrida(s).commitPrueba).toBeUndefined();
    expect(corrida(s).registro!.find((r) => r.pasoId === 'co-prueba')!.resumen).toMatch(/no reproduce el error/);
  });

  it('Pedir cambios vuelve a Martín con la instrucción de Johan', async () => {
    const s = montarCO();
    s.carriles.recibir(pedidoCO);
    await s.carriles.esperar();
    expect(await s.despachar(tarjeta(s, 'aprobar_spec')!.id, 'cambios', 'Es de lógica: que lo corrija Johnatan.')).toEqual({ ok: true });
    await s.carriles.esperar();
    expect(llamadasDe(s, 'hallazgo')).toHaveLength(2);
    expect(llamadasDe(s, 'hallazgo')[1].mensaje).toContain('Es de lógica: que lo corrija Johnatan.');
    expect(tarjeta(s, 'aprobar_spec')).toBeDefined();
  });
});
