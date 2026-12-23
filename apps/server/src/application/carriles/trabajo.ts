// Caso de uso: el trabajo de los pasos de un carril después del brief (fase 11, parte 2). Cada paso
// lo hace su agente con solo sus herramientas, dentro de la copia del repositorio; los comandos
// corren en Docker. La fábrica (no el agente) hace los commits, revisa que Desarrollo no toque las
// pruebas, corre la suite, sube la rama y abre el PR. Después de cada paso, la corrida sigue, vuelve
// a Desarrollo o se reintenta; al agotar intentos, vueltas o tokens, llega una decisión a Johan.
import type { Carril, Corrida, Decision, PasoCarril, Peticion, RegistroPaso, UsoIA } from '@jt/shared';
import { accionDePaso, esRepoLocal, esquemaAporteIA, esquemaDiagnosticoIA, esquemaDisenoIA, esquemaImplIA, esquemaPlanIA, esquemaPrIA, esquemaRevisionIA, esquemaSeguridadIA, esquemaSpecIA, esquemaSuiteIA, numeroDeCorrida } from '@jt/shared';
import { perfilDeTrabajo, sistemaDePaso } from '../../domain/carriles/brief';
import { mensajeDePaso } from '../../domain/carriles/mensajes';
import { agenteDelPaso, esUltimaImplementacion, nombreRama, pasoOmitido, rutaDeCorrida, tipoDePaso, transicion, type ResultadoPaso, type TipoPaso } from '../../domain/carriles/pasos';
import { carpetaDiseno, documentoDiseno, firmaDiseno } from '../../domain/carriles/diseno';
import { aplicarDiagnostico, destinosDiagnostico, historialDiagnostico, tocaDiagnostico, volverConPruebasCorregidas } from '../../domain/carriles/diagnostico';
import { configProyecto, type ConfigProyecto } from '../../domain/carriles/proyecto';
import { esArchivoDePreparacion, patronesActivos, patronesAutorizables, permitidoPorExcepcion } from '../../domain/carriles/autorizacion';
import { limitarCuerpoPr } from '../../domain/carriles/cuerpo-pr';
import { extraerJson } from '../../domain/ia/json';
import type { PuertoContenedor, ResultadoContenedor } from '../../ports/contenedor';
import type { PuertoCopias } from '../../ports/copias';
import type { PuertoPrs } from '../../ports/git';
import { ErrorAccesoIA, HERRAMIENTA_EJECUTAR, type LlamadaIA } from '../../ports/modelo-ia';
import { HERRAMIENTAS_STITCH } from '../../ports/stitch';
import type { DepsCarriles } from './carriles';
import { AJUSTE_LOCALES } from '../consultar-metricas';

/** Un esquema que valida la respuesta de un agente (los de @jt/shared, con Zod). */
interface Esquema<T> {
  safeParse(v: unknown): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

/** Vueltas a Desarrollo permitidas (revisión o suite); la siguiente pide una decisión. */
export const MAX_VUELTAS = 2;
/** Tiempo máximo de un comando en Docker. */
const LIMITE_COMANDO_MS = 15 * 60_000;
/** Lo que se muestra de una salida de pruebas en un error o en la vuelta a Desarrollo. */
const COLA_SALIDA = 3000;
export const ESPERA_TOKEN = 'Claude rechaza el token del plan: la corrida sigue cuando vuelva a funcionar (revisa la alerta y usa Verificar conexión).';

/** Lo que el trabajo necesita de los carriles (los ayudantes que comparten con el brief). */
export interface AyudantesTrabajo {
  deps: DepsCarriles;
  llamar(l: LlamadaIA): Promise<{ texto: string; tokens: number }>;
  guardarCorrida(c: Corrida, extra?: { peticiones?: Peticion[]; decisiones?: Decision[] }, evento?: string): void;
  hito(areaId: Decision['areaOrigenId'], texto: string, etiqueta?: 'IMPORTANTE'): void;
  ponerOcupado(id: string, texto: string | null, corridaId: string | null): void;
  publicarMetricas(): void;
}

/** El resultado de un paso: a dónde va la corrida, qué cambió en ella y qué queda en su registro. */
interface Hecho {
  resultado: ResultadoPaso;
  resumen: string;
  archivos?: string[];
  commit?: string;
  aporte?: string;
  cambios?: Partial<Corrida>;
}

const capitalizar = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const corto = (t: string, n = 60) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
const cola = (t: string) => (t.length > COLA_SALIDA ? `…${t.slice(-COLA_SALIDA)}` : t).trim();
/** Orden en que trabajan los especialistas de Desarrollo en Nueva función: datos, backend, frontend. */
const ORDEN_ESPECIALISTAS = ['andres', 'johnatan', 'camila'];
/** Archivos de prueba: *.test.*, *.spec.*, o dentro de __tests__, test/ o tests/. */
export const esArchivoDePrueba = (ruta: string) => /(^|\/)(__tests__|tests?)\/|\.(test|spec)\.[a-z0-9]+$/i.test(ruta);
/** Lo que se le dice a Brayan cuando el proyecto todavía no tiene comando de pruebas. */
const PREPARAR_PROYECTO = 'El repositorio todavía no tiene con qué correr pruebas (ni script "test" en package.json ni fabrica.json). Además de las pruebas, prepara solo lo mínimo para correrlas, en la raíz: package.json con el script "test" y el corredor de pruebas (por ejemplo Vitest) instalado con la herramienta ejecutar para que quede el archivo de bloqueo, la configuración del corredor (vitest.config.* o vite.config.*), tsconfig*.json, .gitignore y un fabrica.json si la spec lo pide. Nada de código de la app: ese lo escribe Desarrollo. Las pruebas deben fallar porque el código todavía no existe.';
const TIPOS_CONVENCIONALES = /^(feat|fix|test|refactor|docs|style|perf|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: .+/;

/** El título del PR en Conventional Commits y con máximo 72 caracteres. */
export function tituloDePr(titulo: string, correccion: boolean): string {
  const t = titulo.trim().replace(/\.$/, '');
  const conTipo = TIPOS_CONVENCIONALES.test(t) ? t : `${correccion ? 'fix' : 'feat'}: ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
  return conTipo.length > 72 ? `${conTipo.slice(0, 71).trimEnd()}…` : conTipo;
}

export function crearTrabajo(a: AyudantesTrabajo) {
  const { deps, llamar, guardarCorrida, hito, ponerOcupado } = a;
  const { almacen, publicador, reloj, alertas, nuevoId, personajes, modelos, carriles } = deps;
  const nombres = Object.fromEntries(Object.entries(personajes).map(([id, p]) => [id, p.nombre]));
  const nombre = (id: string) => nombres[id] ?? capitalizar(id);
  const num = (c: Pick<Corrida, 'id'>) => `#${numeroDeCorrida(c.id)}`;
  const volumenDe = (c: Pick<Corrida, 'id'>) => `jtf-${c.id}-nm`;

  /** La ruta y el paso actual de una corrida. */
  function pasoDe(c: Corrida) {
    const carril = carriles.find((x) => x.id === c.carrilId);
    const p = c.peticionId ? almacen.leerPeticion(c.peticionId) : null;
    const ruta = carril ? rutaDeCorrida(carril, p?.brief) : [];
    return { carril, p, ruta, paso: ruta[c.pasoActual] as PasoCarril | undefined };
  }

  /** Quien diagnostica una corrida trabada: Calidad. */
  const CALIDAD = 'brayan';

  /**
   * La tarjeta cuando la corrida se detiene (intentos, vueltas o tokens agotados). Salvo por el
   * tope de tokens, trae "Mandar a Calidad": Brayan revisa dónde está el error.
   */
  function detener(c: Corrida, paso: PasoCarril, motivo: string, conCalidad = true) {
    const d: Decision = {
      id: `d-${nuevoId()}`, tipo: 'reintentos_agotados', areaOrigenId: paso.areaId, corridaId: c.id, prioridad: 'alta', estado: 'pendiente', creada: reloj.ahora(),
      titulo: `La corrida ${num(c)} se detuvo: ${nombre(agenteDelPaso(paso, c))} ${accionDePaso(paso.id)}`,
      contexto: corto(motivo, 300),
      opciones: [
        { id: 'reintentar', texto: 'Reintentar', accion: 'aprobar_paso' },
        ...(conCalidad ? [{ id: 'calidad', texto: 'Mandar a Calidad', accion: 'mandar_a_calidad' as const }] : []),
        { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' },
      ],
    };
    guardarCorrida({ ...c, estado: 'esperando_aprobacion', error: motivo, motivoEspera: undefined }, { decisiones: [d] }, 'corrida.detenida');
    publicador.publicar({ tipo: 'decision.nueva', decision: d });
    hito(paso.areaId, `La corrida ${num(c)} se detuvo y espera tu decisión: ${corto(motivo, 160)}`, 'IMPORTANTE');
  }

  /**
   * Una regla de la fábrica traba la corrida: la tarjeta pide a Johan que autorice la excepción para
   * ese paso (los archivos que necesita cambiar), solo en esta corrida.
   */
  function pedirAutorizacion(c: Corrida, paso: PasoCarril, motivo: string, archivos: string[]) {
    const d: Decision = {
      id: `d-${nuevoId()}`, tipo: 'reintentos_agotados', areaOrigenId: paso.areaId, corridaId: c.id, prioridad: 'alta', estado: 'pendiente', creada: reloj.ahora(),
      titulo: `La corrida ${num(c)} necesita tu autorización: ${nombre(agenteDelPaso(paso, c))} ${accionDePaso(paso.id)}`,
      contexto: corto(`${nombre(CALIDAD)} (Calidad): ${motivo} Archivos: ${archivos.join(', ')}.`, 400),
      opciones: [
        { id: 'autorizar', texto: 'Autorizar', accion: 'autorizar_excepcion' },
        { id: 'reintentar', texto: 'Reintentar', accion: 'aprobar_paso' },
        { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' },
      ],
    };
    const autorizaciones = [...(c.autorizaciones ?? []), { pasoId: paso.id, archivos, motivo: corto(motivo, 600), aprobada: false }];
    guardarCorrida({ ...c, estado: 'esperando_aprobacion', error: `${nombre(CALIDAD)} (Calidad) pide tu autorización: ${motivo}`, motivoEspera: undefined, autorizaciones }, { decisiones: [d] }, 'corrida.detenida');
    publicador.publicar({ tipo: 'decision.nueva', decision: d });
    hito(paso.areaId, `La corrida ${num(c)} necesita tu autorización para seguir: ${corto(motivo, 160)}`, 'IMPORTANTE');
  }

  /**
   * La tarjeta "Aprobar spec": Johan aprueba la spec y el diseño, pide cambios con una instrucción o
   * cancela. En Corrección es "Aprobar la corrección": el error que documentó Martín y quién lo corrige.
   */
  function pedirAprobacion(c: Corrida, aprobacion: PasoCarril) {
    const pantallas = c.pantallas?.length ? ` y ${c.pantallas.length} pantalla${c.pantallas.length === 1 ? '' : 's'} de Stitch` : '';
    const p = c.peticionId ? almacen.leerPeticion(c.peticionId) : null;
    const correccion = c.carrilId === 'correccion';
    const pedido = p ? `: «${corto(p.texto)}»` : '';
    const d: Decision = {
      id: `d-${nuevoId()}`, tipo: 'aprobar_spec', areaOrigenId: correccion ? 'auditoria' : 'producto', corridaId: c.id, ...(c.peticionId ? { peticionId: c.peticionId } : {}),
      prioridad: 'alta', estado: 'pendiente', creada: reloj.ahora(),
      titulo: correccion ? `Aprobar la corrección de la corrida ${num(c)}${pedido}` : `Aprobar la spec de la corrida ${num(c)}${pedido}`,
      contexto: correccion
        ? `Martín documentó el error. Lo corrige: ${nombre(c.especialista ?? 'johnatan')} (Desarrollo). Revísalo con «Ver error documentado» antes de que Calidad escriba la prueba que lo reproduce. Si debe corregirlo otra persona, usa «Pedir cambios».`
        : `Tiffanni escribió la spec y Carolina el diseño${pantallas}. Revísalos con «Ver spec y diseño» antes de que Calidad escriba las pruebas.`,
      opciones: [
        { id: 'aprobar', texto: 'Aprobar', accion: 'aprobar_paso' },
        { id: 'cambios', texto: 'Pedir cambios', accion: 'pedir_cambios' },
        { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' },
      ],
    };
    guardarCorrida({ ...c, motivoEspera: undefined }, { decisiones: [d] }, 'corrida.espera_aprobacion');
    publicador.publicar({ tipo: 'decision.nueva', decision: d });
    hito(aprobacion.areaId, `${correccion ? 'La corrección' : 'La spec'} de la corrida ${num(c)} espera tu aprobación.`, 'IMPORTANTE');
  }

  /** Cierra un paso: guarda la corrida en su siguiente estado y lleva el trabajo al área siguiente. */
  function cerrarPaso(c: Corrida, ruta: PasoCarril[], paso: PasoCarril, r: ResultadoPaso) {
    const siguiente = transicion(c, ruta, r, { reintentosMax: alertas.reintentosMax, maxVueltas: MAX_VUELTAS });
    const quien = agenteDelPaso(paso, c);
    const destinoAprobacion = ruta[siguiente.pasoActual];
    if (r.tipo === 'ok' && siguiente.estado === 'esperando_aprobacion' && destinoAprobacion && tipoDePaso(destinoAprobacion) === 'aprobacion') {
      pedirAprobacion(siguiente, destinoAprobacion);
      return;
    }
    if (siguiente.estado === 'esperando_aprobacion' && tipoDePaso(ruta[siguiente.pasoActual] ?? paso) !== 'fusion') {
      const motivo = r.tipo === 'volver'
        ? `Volvió a Desarrollo ${siguiente.vueltas} veces. Lo último: ${r.motivo}`
        : `${nombre(quien)} no pudo terminar el paso tras ${siguiente.intentosPaso} intentos: ${r.tipo === 'fallo' ? r.error : ''}`;
      // Antes de preguntar a Johan, Calidad busca el área responsable (salvo un fallo del entorno).
      if (tocaDiagnostico(siguiente, motivo)) {
        guardarCorrida({ ...siguiente, estado: 'en_cola', diagnostico: { motivo } }, {}, 'corrida.a_calidad');
        hito('qa', `La corrida ${num(c)} se trabó cuando ${nombre(quien)} ${accionDePaso(paso.id)}: ${nombre(CALIDAD)} revisa dónde está el error.`);
        return;
      }
      detener(siguiente, paso, motivo);
      return;
    }
    if (r.tipo === 'ok') {
      guardarCorrida(siguiente, {}, 'corrida.paso_terminado');
      const destino = ruta[siguiente.pasoActual];
      // El responsable lleva el trabajo a la entrega del área siguiente y vuelve a su puesto.
      if (destino && destino.areaId !== paso.areaId) {
        publicador.publicar({ tipo: 'personaje.mover', id: quien, origenAreaId: paso.areaId, destinoAreaId: destino.areaId });
      }
    } else if (r.tipo === 'volver') {
      guardarCorrida(siguiente, {}, 'corrida.vuelve');
      hito(paso.areaId, `La corrida ${num(c)} vuelve a Desarrollo: ${corto(r.motivo, 160)}`);
      const destino = ruta[siguiente.pasoActual];
      if (destino && destino.areaId !== paso.areaId) {
        publicador.publicar({ tipo: 'personaje.mover', id: quien, origenAreaId: paso.areaId, destinoAreaId: destino.areaId });
      }
    } else {
      guardarCorrida(siguiente, {}, 'corrida.reintento');
    }
  }

  /**
   * Carpeta local: la rama de la corrida queda en el repositorio de Johan, sin PR. La tarjeta le pide
   * revisarla y fusionarla en develop con git; la fábrica revisa cada 5 minutos si ya lo hizo.
   */
  async function entregarEnCarpeta(x: { c: Corrida; carpeta: string; copias: PuertoCopias }, titulo: string): Promise<Hecho> {
    const rama = x.c.rama!;
    await x.copias.entregarLocal(x.carpeta, rama);
    const sha = await x.copias.cabeza(x.carpeta);
    const ruta = almacen.leerAjuste<Record<string, string>>(AJUSTE_LOCALES)?.[x.c.repo!] ?? 'tu carpeta';
    const d: Decision = {
      id: `d-${nuevoId()}`, tipo: 'revisar_pr', areaOrigenId: 'devsecops', corridaId: x.c.id, ...(x.c.peticionId ? { peticionId: x.c.peticionId } : {}),
      prioridad: 'media', estado: 'pendiente', creada: reloj.ahora(),
      titulo: `Revisar la rama local de la corrida ${num(x.c)}: ${titulo}`,
      contexto: `La rama ${rama} quedó en ${ruta}, sin tocar tus archivos ni tu rama actual. Revísala y fusiónala en develop con git (por ejemplo, git switch develop y git merge --no-ff ${rama}); la fábrica lo nota en unos 5 minutos. Si la borras sin fusionar, la corrida queda cancelada. Descartar cancela la corrida y borra esa rama.`,
      opciones: [{ id: 'descartar', texto: 'Descartar', accion: 'cancelar_corrida' }],
    };
    almacen.guardar({ decisiones: [d] });
    publicador.publicar({ tipo: 'decision.nueva', decision: d });
    return ok(`Dejó la rama ${rama} en tu carpeta: ${titulo}`, { cambios: { ramaLocal: { rama, sha }, prBorrador: undefined } });
  }

  /** Trabaja el paso actual de la corrida (del segundo en adelante). */
  async function trabajar(inicial: Corrida) {
    let c = inicial;
    const { carril, p, ruta, paso } = pasoDe(c);
    if (!carril || !p || !paso) {
      guardarCorrida({ ...c, estado: 'fallida', fin: reloj.ahora(), error: 'La corrida no tiene un paso válido en su ruta.' }, {}, 'corrida.fallida');
      return;
    }
    const tope = carril.maxTokensCorrida;
    if (tope && c.tokens - (c.tokensAprobados ?? 0) >= tope) {
      detener(c, paso, `La corrida pasó su tope de ${tope.toLocaleString('es-CO')} tokens (lleva ${c.tokens.toLocaleString('es-CO')}).`, false);
      return;
    }
    // Trabada: Calidad revisa dónde está el error antes que el paso.
    if (c.diagnostico) return diagnosticar(c, carril, p, ruta, paso);
    const tipo = tipoDePaso(paso);
    const agente = agenteDelPaso(paso, c);
    const inicio = reloj.ahora();
    if (pasoOmitido(c, paso)) {
      // El plan de Asley no necesita a este especialista: el paso queda en el registro sin llamar a nadie.
      const registro: RegistroPaso = { pasoId: paso.id, agenteId: agente, inicio, fin: inicio, resultado: 'omitido', resumen: 'El plan de Asley no necesita este paso.', archivos: [], tokens: 0 };
      guardarCorrida({ ...transicion(c, ruta, { tipo: 'ok' }, { reintentosMax: alertas.reintentosMax, maxVueltas: MAX_VUELTAS }), registro: [...(c.registro ?? []), registro] }, {}, 'corrida.paso_omitido');
      return;
    }
    let ctx: ContextoPaso | undefined;
    ponerOcupado(agente, `${capitalizar(accionDePaso(paso.id))} de «${corto(p.texto)}»`, c.id);
    try {
      // La copia y la rama de la corrida (si tiene repositorio); sin repositorio, la carpeta vacía.
      let carpeta = deps.carpetaSinRepo;
      const { copias } = deps;
      if (c.repo && copias) {
        carpeta = await copias.preparar(c.repo, c.carpeta ?? copias.carpetaDe(c.repo, c.id, p.texto));
        const rama = c.rama ?? nombreRama(c, p.texto);
        await copias.rama(carpeta, rama);
        if (c.carpeta !== carpeta || c.rama !== rama) { c = { ...c, carpeta, rama }; guardarCorrida(c); }
      }

      ctx = new ContextoPaso(c, p, carril, paso, agente, carpeta);
      // Los adjuntos de Johan en la copia (si la copia se rehízo, se vuelven a copiar).
      if (p.archivos.length && c.carpeta && deps.adjuntos) ctx.carpetaAdjuntos = await deps.adjuntos.copiarALaCopia(p.archivos, carpeta).catch(() => null);
      // El diseño (ya aprobado, si el carril lo pide) entra al repositorio antes del primer paso que
      // trabaja en la copia después de Carolina: nunca un borrador.
      if (!ANTES_DEL_DISENO.has(tipo)) await guardarDisenoEnRepo(ctx);
      const hecho = await PASOS[tipo](ctx);
      // El paso pudo guardar avances en la corrida (por ejemplo, el commit de la prueba).
      c = ctx.c;
      const { tokens, modelo } = ctx;
      const registro: RegistroPaso = {
        pasoId: paso.id, agenteId: agente, inicio, fin: reloj.ahora(), resultado: hecho.resultado.tipo === 'ok' ? 'ok' : hecho.resultado.tipo === 'volver' ? 'rechazado' : 'fallo',
        resumen: hecho.resumen, archivos: hecho.archivos ?? [], tokens, ...(hecho.commit ? { commit: hecho.commit } : {}), ...(modelo ? { modelo } : {}), ...(hecho.aporte ? { aporte: hecho.aporte } : {}),
      };
      c = { ...c, ...hecho.cambios, tokens: c.tokens + tokens, registro: [...(c.registro ?? []), registro] };
      if (hecho.resultado.tipo === 'ok') hito(paso.areaId, `${nombre(agente)} ${accionDePaso(paso.id)} en la corrida ${num(c)}: ${corto(hecho.resumen, 160)}`);
      cerrarPaso(c, ruta, paso, hecho.resultado);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      const tokens = ctx?.tokens ?? 0;
      if (ctx) c = ctx.c;
      c = { ...c, tokens: c.tokens + tokens, registro: [...(c.registro ?? []), { pasoId: paso.id, agenteId: agente, inicio, fin: reloj.ahora(), resultado: 'fallo', resumen: corto(error, 400), archivos: [], tokens }] };
      if (e instanceof ErrorAccesoIA) {
        // El token no sirve: la corrida espera en la cola (sin gastar intentos) hasta que vuelva.
        guardarCorrida({ ...c, estado: 'en_cola', error, motivoEspera: ESPERA_TOKEN }, {}, 'corrida.sin_acceso');
      } else {
        cerrarPaso(c, ruta, paso, { tipo: 'fallo', error });
      }
    } finally {
      ponerOcupado(agente, null, null);
      a.publicarMetricas();
    }
  }

  /** Lo que un paso tiene a mano: la corrida, su agente, su carpeta, Claude, Docker y git. */
  class ContextoPaso {
    tokens = 0;
    modelo?: string;
    /** Dónde quedaron los adjuntos en la copia; null si no hay o no se pudieron copiar. */
    carpetaAdjuntos: string | null = null;
    constructor(public c: Corrida, public p: Peticion, public carril: Carril, public paso: PasoCarril, public agente: string, public carpeta: string) {}

    get copias(): PuertoCopias {
      if (!deps.copias || !this.c.repo) throw new Error('Este paso necesita la copia del repositorio: falta CORRIDAS_DIR o la corrida no tiene repositorio.');
      return deps.copias;
    }

    get contenedor(): PuertoContenedor {
      if (!deps.contenedor) throw new Error('Los pasos con comandos necesitan Docker Desktop abierto.');
      return deps.contenedor;
    }

    async config(): Promise<ConfigProyecto> {
      return configProyecto(await this.copias.archivosProyecto(this.carpeta));
    }

    /** Un comando en el contenedor de la corrida. */
    async comando(imagen: string, comando: string): Promise<ResultadoContenedor> {
      const r = await this.contenedor.ejecutar({ carpeta: this.carpeta, imagen, comando, volumen: volumenDe(this.c), limiteMs: LIMITE_COMANDO_MS });
      if (r.codigo === -1 && /No se pudo ejecutar Docker/.test(r.salida)) throw new Error(r.salida);
      return r;
    }

    /** La herramienta "ejecutar" del agente: el comando en Docker y su salida. */
    ejecutar = async (comando: string) => {
      const cfg = await this.config();
      const r = await this.comando(cfg.imagen, comando);
      return `Código de salida: ${r.codigo}${r.agotado ? ' (se detuvo por tiempo)' : ''}\n${r.salida}`;
    };

    /** Instala y corre la suite del proyecto en Docker (la fábrica, no el agente). */
    async suite(cfg: ConfigProyecto): Promise<ResultadoContenedor> {
      if (!cfg.pruebas) throw new Error('El proyecto no tiene comando de pruebas: agrega el script "test" a package.json o un fabrica.json.');
      return this.comando(cfg.imagen, [cfg.instalar, cfg.pruebas].filter(Boolean).join(' && '));
    }

    /**
     * Llama al agente del paso: su perfil de trabajo, las instrucciones del paso y el mensaje con la
     * corrida. Valida el JSON de la respuesta y, si no cumple, le pide una vez más con el error.
     */
    async agenteResponde<T>(esquema: Esquema<T>, o: { uso: UsoIA; instrucciones: string; permitidas: string[]; extra?: Record<string, string>; mcp?: NonNullable<LlamadaIA['herramientas']>['mcp'] }): Promise<T> {
      const per = personajes[this.agente] ?? { nombre: nombre(this.agente), cargo: '', perfil: '' };
      const texto = deps.instruccionesPasos?.[o.instrucciones];
      if (!texto) throw new Error(`Faltan las instrucciones del paso (data/prompts/pasos/${o.instrucciones}.txt).`);
      const conComandos = o.permitidas.includes(HERRAMIENTA_EJECUTAR);
      const autorizados = patronesActivos(this.c, this.paso.id);
      const extra = autorizados.length
        ? { ...o.extra, autorizacion_de_johan: `Johan autorizó que este paso cambie, además de lo habitual: ${autorizados.join(', ')}. Úsalo solo para lo que hace falta.` }
        : o.extra;
      const llamada: LlamadaIA = {
        uso: o.uso, personajeId: this.agente, modelo: modelos.usos[o.uso],
        sistema: sistemaDePaso({ base: deps.promptTrabajo, nombre: per.nombre, cargo: per.cargo, trabajo: perfilDeTrabajo(per.perfil), instrucciones: texto }),
        mensaje: mensajeDePaso({ peticion: this.p, corrida: this.c, paso: this.paso, nombres, extra, carpetaAdjuntos: this.carpetaAdjuntos }),
        herramientas: { permitidas: o.permitidas, carpeta: this.carpeta, maxTurnos: this.paso.maxTurnos ?? 40, ...(conComandos ? { ejecutar: this.ejecutar } : {}), ...(o.mcp ? { mcp: o.mcp } : {}) },
      };
      this.modelo = llamada.modelo.modelo;
      let r = await llamar(llamada);
      this.tokens += r.tokens;
      let v = esquema.safeParse(extraerJson(r.texto));
      if (!v.success) {
        const problema = v.error.issues.slice(0, 3).map((i) => `${i.path.map(String).join('.') || 'respuesta'}: ${i.message}`).join('; ');
        r = await llamar({ ...llamada, mensaje: `${llamada.mensaje}\n\nTu respuesta anterior no cumplía el formato (${problema}). Responde solo con el JSON que pide <salida>, sin texto antes ni después.` });
        this.tokens += r.tokens;
        v = esquema.safeParse(extraerJson(r.texto));
      }
      if (!v.success) throw new Error(`${nombre(this.agente)} no respondió con el formato del paso dos veces seguidas.`);
      return v.data;
    }
  }

  const LEER = ['Read', 'Grep', 'Glob'];
  const ok = (resumen: string, extra: Omit<Hecho, 'resultado' | 'resumen'> = {}): Hecho => ({ resultado: { tipo: 'ok' }, resumen, ...extra });
  const fallo = (error: string): Hecho => ({ resultado: { tipo: 'fallo', error }, resumen: error });
  const volver = (motivo: string, resumen: string): Hecho => ({ resultado: { tipo: 'volver', motivo }, resumen });

  /**
   * Brayan corrige sus propias pruebas de aceptación cuando el error está en ellas (por ejemplo, no
   * compilan): solo puede cambiar esos archivos. Queda en su commit, que pasa a ser la versión
   * protegida de las pruebas; con la suite en rojo después, la corrida vuelve a Desarrollo.
   */
  async function corregirPruebas(x: ContextoPaso, pruebas: string[], encontrado: string, resumen: string): Promise<Hecho> {
    const arreglo = await arreglarPruebas(x, pruebas, encontrado);
    if ('error' in arreglo) return fallo(arreglo.error);
    const { sha, tocados, resumen: f } = arreglo;
    const despues = await x.suite(await x.config());
    if (despues.codigo !== 0) return volver(`La suite quedó en rojo después de corregir la prueba:\n${cola(despues.salida)}`, `${resumen} Corregí mi prueba, pero la suite quedó en rojo.`);
    return ok(`${resumen} Corregí mi prueba: ${f}`, { archivos: tocados, commit: sha, cambios: { commitPrueba: sha } });
  }

  /** Brayan corrige solo las pruebas protegidas, en su commit (la nueva versión protegida). */
  async function arreglarPruebas(x: ContextoPaso, pruebas: string[], encontrado: string): Promise<{ sha: string; tocados: string[]; resumen: string } | { error: string }> {
    const f = await x.agenteResponde(esquemaImplIA, {
      uso: 'suite', instrucciones: 'suite-pruebas', permitidas: ['Read', 'Write', 'Edit', 'Grep', 'Glob', HERRAMIENTA_EJECUTAR],
      extra: { pruebas_que_corriges: pruebas.join('\n'), lo_que_encontraste: encontrado },
    });
    const tocados = await x.copias.cambiados(x.carpeta, await x.copias.cabeza(x.carpeta));
    const otros = tocados.filter((t) => !pruebas.includes(t));
    if (otros.length) {
      await x.copias.descartar(x.carpeta);
      return { error: `Al corregir su prueba cambió otros archivos (${otros.join(', ')}): se deshacen sus cambios.` };
    }
    const sha = await x.copias.guardar(x.carpeta, `test: corregir la prueba de la corrida ${numeroDeCorrida(x.c.id)}\n\n${f.resumen}`);
    if (!sha) return { error: 'Encontró un error en su prueba, pero no la cambió.' };
    x.c = { ...x.c, commitPrueba: sha };
    guardarCorrida(x.c);
    return { sha, tocados, resumen: f.resumen };
  }

  /**
   * Diagnóstico de Calidad de una corrida trabada: Brayan lee el historial, el código y lo que
   * falló, y la manda al paso responsable (o corrige él mismo sus pruebas y sigue Desarrollo). Solo
   * si nadie del equipo puede arreglarlo, o si el diagnóstico falla, la corrida espera a Johan.
   */
  async function diagnosticar(inicial: Corrida, carril: Carril, p: Peticion, ruta: PasoCarril[], paso: PasoCarril) {
    let c = inicial;
    const motivo = c.diagnostico!.motivo;
    const inicio = reloj.ahora();
    let x: ContextoPaso | undefined;
    ponerOcupado(CALIDAD, `Revisa por qué se trabó «${corto(p.texto)}»`, c.id);
    const cerrar = (cc: Corrida, resumen: string, tokens: number): Corrida => ({
      ...cc, diagnostico: undefined, diagnosticos: (inicial.diagnosticos ?? 0) + 1, tokens: inicial.tokens + tokens,
      registro: [...(inicial.registro ?? []), { pasoId: 'diagnostico', agenteId: CALIDAD, inicio, fin: reloj.ahora(), resultado: 'ok', resumen: corto(resumen, 400), archivos: [], tokens }],
    });
    try {
      let carpeta = deps.carpetaSinRepo;
      const { copias } = deps;
      if (c.repo && copias) {
        carpeta = await copias.preparar(c.repo, c.carpeta ?? copias.carpetaDe(c.repo, c.id, p.texto));
        if (c.rama) await copias.rama(carpeta, c.rama);
      }
      x = new ContextoPaso(c, p, carril, paso, CALIDAD, carpeta);
      const pruebas = c.archivosPrueba ?? [];
      const lista = [
        ...destinosDiagnostico(c, ruta).map((d) => `- ${d.id}: ${nombre(agenteDelPaso(d, c))} ${accionDePaso(d.id)}`),
        ...(pruebas.length ? [`- pruebas: tú corriges las pruebas protegidas (${pruebas.join(', ')}); después sigue Desarrollo`] : []),
        '- autorizacion: una regla de la fábrica (no el código) impide que un paso haga lo necesario; di en "paso" cuál y en "archivos" qué debe poder cambiar, y Johan lo autoriza',
        '- johan: nadie del equipo puede arreglarlo (Docker, GitHub, tokens, la red o una decisión que solo toma Johan)',
      ].join('\n');
      const diff = c.repo && copias ? await copias.diff(carpeta).catch(() => '') : '';
      const r = await x.agenteResponde(esquemaDiagnosticoIA, {
        uso: 'diagnostico', instrucciones: 'diagnostico', permitidas: [...LEER, HERRAMIENTA_EJECUTAR],
        extra: { motivo_de_la_detencion: motivo, historial_de_la_corrida: historialDiagnostico(c, nombre) || 'Sin pasos todavía.', a_quien_puedes_mandarla: lista, ...(diff ? { diff } : {}) },
      });
      const instrucciones = r.instrucciones || r.resumen;
      let siguiente: Corrida | null = null;
      let problema = '';
      if (r.responsable === 'pruebas' && pruebas.length) {
        const arreglo = await arreglarPruebas(x, pruebas, instrucciones);
        if ('error' in arreglo) problema = `encontró el error en sus pruebas, pero no pudo corregirlas: ${arreglo.error}`;
        else siguiente = volverConPruebasCorregidas(x.c, ruta, arreglo.resumen);
      } else if (r.responsable === 'autorizacion') {
        const archivos = patronesAutorizables(r.archivos ?? []);
        const pasoAut = ruta.find((q) => q.id === r.paso) ?? paso;
        if (archivos.length) {
          pedirAutorizacion(cerrar(x.c, `Diagnóstico: ${r.resumen} Pide la autorización de Johan.`, x.tokens), pasoAut, `${r.resumen}${r.instrucciones ? ` ${r.instrucciones}` : ''}`, archivos);
          return;
        }
      } else if (r.responsable !== 'johan') {
        siguiente = aplicarDiagnostico(x.c, ruta, r.responsable, instrucciones);
      }
      if (siguiente) {
        const destino = ruta[siguiente.pasoActual]!;
        const quien = agenteDelPaso(destino, siguiente);
        guardarCorrida(cerrar({ ...siguiente, diagnosticos: undefined }, `Diagnóstico: ${r.resumen} Sigue ${nombre(quien)}.`, x.tokens), {}, 'corrida.diagnosticada');
        hito('qa', `${nombre(CALIDAD)} revisó por qué se trabó la corrida ${num(c)}: ${corto(r.resumen, 160)} Sigue ${nombre(quien)} (${accionDePaso(destino.id)}).`);
        // Brayan lleva el trabajo al área responsable y vuelve a su puesto.
        if (destino.areaId !== 'qa') publicador.publicar({ tipo: 'personaje.mover', id: CALIDAD, origenAreaId: 'qa', destinoAreaId: destino.areaId });
        return;
      }
      const explicacion = problema ? `${nombre(CALIDAD)} (Calidad) ${problema}` : `${nombre(CALIDAD)} (Calidad) lo revisó: ${r.resumen}${r.instrucciones ? ` ${r.instrucciones}` : ''}`;
      detener(cerrar(x.c, `Diagnóstico: ${r.resumen} Necesita a Johan.`, x.tokens), paso, `${explicacion}\n\nLo que pasó: ${motivo}`);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      const tokens = x?.tokens ?? 0;
      if (e instanceof ErrorAccesoIA) {
        // El token no sirve: espera en la cola con el diagnóstico pendiente, sin gastar uno.
        guardarCorrida({ ...c, tokens: c.tokens + tokens, estado: 'en_cola', error, motivoEspera: ESPERA_TOKEN }, {}, 'corrida.sin_acceso');
      } else {
        c = cerrar(x?.c ?? c, `Diagnóstico sin terminar: ${error}`, tokens);
        detener(c, paso, `${nombre(CALIDAD)} (Calidad) no pudo revisarla: ${corto(error, 200)}\n\nLo que pasó: ${motivo}`);
      }
    } finally {
      ponerOcupado(CALIDAD, null, null);
      a.publicarMetricas();
    }
  }

  /** El paso ya entregó código antes en esta corrida (ahora vuelve). */
  const yaImplementado = (x: ContextoPaso) => (x.c.registro ?? []).some((r) => r.pasoId === x.paso.id && r.resultado === 'ok' && !!r.commit);

  /** Pasos que van antes del diseño o son el diseño mismo: ahí todavía no se guarda en el repositorio. */
  const ANTES_DEL_DISENO = new Set<TipoPaso>(['brief', 'spec', 'diseno', 'aprobacion']);

  /**
   * Guarda el diseño de Carolina en la rama de la corrida, en docs/diseno/<rama>/: diseno.md (con el
   * pedido y la spec) y las pantallas de Stitch en PNG, en su propio commit. Lo hace la fábrica, no
   * Carolina; si el diseño ya está guardado tal cual, no hace nada.
   */
  async function guardarDisenoEnRepo(x: ContextoPaso) {
    const c = x.c;
    const { archivos } = deps;
    if (!c.diseno || !c.repo || !archivos) return;
    const firma = firmaDiseno({ diseno: c.diseno, pantallas: c.pantallas });
    if (c.disenoEnRepo === firma) return;
    const carpeta = carpetaDiseno(c.rama, c.id);
    await archivos.escribirEnLaCopia(x.carpeta, `${carpeta}/diseno.md`, new TextEncoder().encode(documentoDiseno({ ...c, diseno: c.diseno }, x.p.texto)));
    let pantallas = 0;
    for (const s of c.pantallas ?? []) {
      const datos = await archivos.leer(c.id, s.archivo);
      if (!datos) continue;
      await archivos.escribirEnLaCopia(x.carpeta, `${carpeta}/${s.archivo}`, datos);
      pantallas++;
    }
    const detalle = `${c.spec ? 'Spec de Tiffanni y diseño' : 'Diseño'} de Carolina${pantallas ? `, con ${pantallas} pantalla${pantallas === 1 ? '' : 's'} de Stitch` : ''}.`;
    await x.copias.guardar(x.carpeta, `docs(diseno): guardar el diseño de la corrida ${numeroDeCorrida(c.id)}\n\n${detalle}`);
    x.c = { ...c, disenoEnRepo: firma };
    guardarCorrida(x.c);
  }

  /** Lo que pidió Johan con "Pedir cambios" (lo leen la spec y el diseño cuando se repiten). */
  const cambiosPedidos = (x: ContextoPaso): Record<string, string> => (x.c.cambiosPedidos ? { cambios_pedidos_por_johan: x.c.cambiosPedidos } : {});

  /**
   * Una parte de Nueva función: el especialista implementa lo suyo del plan con TDD unitario, sin
   * tocar las pruebas de aceptación de Brayan. Si es el último del plan, toda la suite debe pasar;
   * si no, basta con su commit (la suite se corre y su resultado queda en el resumen).
   */
  /** Las pantallas de Stitch de Carolina, copiadas a la copia de la corrida, como referencia visual. */
  async function pantallasDeReferencia(x: ContextoPaso): Promise<Record<string, string>> {
    if (!x.c.pantallas?.length || !deps.archivos) return {};
    const carpeta = await deps.archivos.copiarALaCopia(x.c.id, x.carpeta);
    return {
      pantallas_de_referencia: x.c.pantallas.map((s) => `- ${carpeta}/${s.archivo}: ${s.titulo}`).join('\n')
        + '\nSon referencia visual (léelas con Read); sigue la spec, no copies los textos de relleno de las imágenes.',
    };
  }

  /**
   * Andrés hace la parte de datos (esquema, migraciones, reglas) en su propio commit, antes de la
   * implementación. No escribe la prueba de la implementación: esa sigue yendo primero en su paso.
   * Si no hace falta cambiar datos, termina sin commit. Nunca toca las pruebas de Brayan.
   */
  async function implDatos(x: ContextoPaso, uso: UsoIA, permitidas: string[]): Promise<Hecho> {
    const desde = await x.copias.cabeza(x.carpeta);
    const r = await x.agenteResponde(esquemaImplIA, {
      uso, instrucciones: 'datos', permitidas, extra: { pruebas_protegidas: (x.c.archivosPrueba ?? []).join('\n') || 'Ninguna.' },
    });
    const cambiados = await x.copias.cambiados(x.carpeta, desde);
    const pruebasTocadas = cambiados.filter((t) => x.c.archivosPrueba?.includes(t) && !permitidoPorExcepcion(t, patronesActivos(x.c, x.paso.id)));
    if (pruebasTocadas.length) {
      await x.copias.descartar(x.carpeta);
      return fallo(`Cambió las pruebas de Brayan (${pruebasTocadas.join(', ')}): el paso se rechaza y se deshacen sus cambios.`);
    }
    if (!cambiados.length) return ok(r.resumen);
    const tipo = x.c.carrilId === 'correccion' ? 'fix' : 'feat';
    const sha = await x.copias.guardar(x.carpeta, `${tipo}: ${nombre(x.agente).toLowerCase()} diseña los datos de la corrida ${numeroDeCorrida(x.c.id)}\n\n${r.resumen}`);
    return ok(r.resumen, { archivos: cambiados, ...(sha ? { commit: sha } : {}), cambios: { pendiente: undefined } });
  }

  async function implPorPartes(x: ContextoPaso, uso: UsoIA, permitidas: string[]): Promise<Hecho> {
    const { ruta } = pasoDe(x.c);
    const ultimo = esUltimaImplementacion(x.c, ruta, x.c.pasoActual);
    const siguientes = (x.c.especialistas ?? []).slice((x.c.especialistas ?? []).indexOf(x.agente) + 1);
    const extra: Record<string, string> = {
      pruebas_de_aceptacion: (x.c.archivosPrueba ?? []).join('\n'),
      tu_parte: ultimo
        ? 'Eres el último del plan: termina tu parte y deja toda la suite en verde, incluidas las pruebas de aceptación.'
        : `Haz solo tu parte del plan. Después trabaja ${siguientes.map(nombre).join(' y ')}: no hace falta que pasen todas las pruebas de aceptación, pero tus pruebas unitarias sí.`,
    };
    // El diseño de Carolina ya llega en <aportes>; Camila además recibe las pantallas de Stitch.
    if (x.agente === 'camila') Object.assign(extra, await pantallasDeReferencia(x));
    const desde = await x.copias.cabeza(x.carpeta);
    const b = await x.agenteResponde(esquemaImplIA, { uso, instrucciones: 'impl-codigo', permitidas, extra });
    const tocados = await x.copias.cambiados(x.carpeta, x.c.commitPrueba ?? desde);
    const pruebasTocadas = tocados.filter((t) => x.c.archivosPrueba?.includes(t) && !permitidoPorExcepcion(t, patronesActivos(x.c, x.paso.id)));
    if (pruebasTocadas.length) {
      await x.copias.descartar(x.carpeta);
      return fallo(`Cambió las pruebas de aceptación de Brayan (${pruebasTocadas.join(', ')}): el paso se rechaza y se deshacen sus cambios.`);
    }
    const r = await x.suite(await x.config());
    if (ultimo && r.codigo !== 0) return fallo(`La suite no pasa${r.agotado ? ' (se detuvo por tiempo)' : ''}:\n${cola(r.salida)}`);
    const cambiados = await x.copias.cambiados(x.carpeta, desde);
    const sha = await x.copias.guardar(x.carpeta, `feat: ${nombre(x.agente).toLowerCase()} implementa su parte de la corrida ${numeroDeCorrida(x.c.id)}\n\n${b.resumen}`);
    if (!sha) {
      if (yaImplementado(x)) return ok(`${b.resumen} El código ya cumplía: no hizo falta cambiarlo.`, { cambios: { pendiente: undefined } });
      return fallo('No cambió ningún archivo en su parte del plan.');
    }
    const estado = ultimo ? '' : r.codigo === 0 ? ' La suite ya pasa.' : ' La suite aún no pasa completa (sigue el resto del plan).';
    return ok(`${b.resumen}${estado}`, { archivos: cambiados, commit: sha, cambios: { pendiente: undefined } });
  }

  const PASOS: Record<TipoPaso, (x: ContextoPaso) => Promise<Hecho>> = {
    brief: async () => fallo('El brief lo arma Juan en su propio paso.'),
    fusion: async () => fallo('La fusión la decide Johan con el PR.'),

    /** Tiffanni escribe la spec leyendo el repositorio; la spec se guarda en la fábrica. */
    /** La spec de Tiffanni o, en Corrección, el error que documenta Martín (con quién lo corrige). */
    async spec(x) {
      const correccion = x.c.carrilId === 'correccion';
      const r = await x.agenteResponde(esquemaSpecIA, { uso: correccion ? 'hallazgo' : 'spec', instrucciones: correccion ? 'hallazgo' : 'spec', permitidas: LEER, extra: cambiosPedidos(x) });
      return ok(r.resumen, { cambios: { spec: r.spec, especialista: r.especialista } });
    },

    /**
     * Carolina describe el diseño y, si Stitch está disponible, genera en un proyecto privado de la
     * corrida las pantallas que pida la spec (sin tope); la fábrica descarga las imágenes. Entran al
     * repositorio después, con el diseño aprobado. Si Stitch falla, sigue solo la descripción.
     */
    async diseno(x) {
      const avisos: string[] = [];
      let proyecto = x.c.stitchProyecto;
      const { stitch, archivos } = deps;
      if (stitch && archivos && !proyecto) {
        try {
          proyecto = await stitch.crearProyecto(`JT Factory · corrida ${num(x.c)}`);
          x.c = { ...x.c, stitchProyecto: proyecto };
          guardarCorrida(x.c);
        } catch (e) {
          avisos.push(`Stitch no respondió (${corto(e instanceof Error ? e.message : String(e), 160)}): el diseño va solo en texto.`);
        }
      }
      const conStitch = !!(stitch && archivos && proyecto);
      const r = await x.agenteResponde(esquemaDisenoIA, {
        uso: 'diseno', instrucciones: 'diseno',
        permitidas: conStitch ? [...LEER, ...HERRAMIENTAS_STITCH] : LEER,
        ...(conStitch ? { mcp: { stitch: stitch!.mcp } } : {}),
        extra: {
          ...cambiosPedidos(x),
          stitch: conStitch
            ? `Proyecto de Stitch de esta corrida: ${proyecto} (projectId: ${proyecto!.replace('projects/', '')}). Genera una pantalla por cada vista distinta de la spec, las que hagan falta (sin variantes repetidas de la misma vista), en español y para computador (deviceType DESKTOP).`
            : 'Stitch no está disponible en esta corrida: entrega solo la descripción y deja "pantallas" vacío.',
        },
      });
      const pantallas: NonNullable<Corrida['pantallas']> = [];
      if (conStitch) {
        for (const [i, s] of r.pantallas.filter((s) => s.pantalla.startsWith(`${proyecto}/`)).entries()) {
          try {
            const archivo = `pantalla-${i + 1}.png`;
            await archivos!.guardar(x.c.id, archivo, await stitch!.imagenDePantalla(s.pantalla));
            pantallas.push({ titulo: s.titulo, archivo, pantalla: s.pantalla });
          } catch (e) {
            avisos.push(`No se pudo descargar «${s.titulo}» de Stitch (${corto(e instanceof Error ? e.message : String(e), 120)}).`);
          }
        }
      }
      const resumen = [r.resumen, pantallas.length ? `${pantallas.length} pantalla${pantallas.length === 1 ? '' : 's'} en Stitch.` : '', ...avisos].filter(Boolean).join(' ');
      return ok(resumen, { aporte: r.diseno, cambios: { diseno: r.diseno, pantallas } });
    },

    aprobacion: async () => fallo('La spec la aprueba Johan desde la bandeja.'),

    /**
     * Brayan escribe las pruebas de aceptación de la spec: deben fallar sin el código y quedan en su
     * propio commit. Desarrollo no puede cambiarlas (la fábrica lo revisa en cada implementación).
     */
    async pruebas(x) {
      // En Corrección es una sola prueba: la que reproduce el error. Se queda para que no vuelva.
      const correccion = x.c.carrilId === 'correccion';
      const base = await x.copias.cabeza(x.carpeta);
      // Un proyecto que empieza desde cero no tiene con qué correr pruebas: Brayan prepara lo mínimo.
      const sinPruebas = !(await x.config()).pruebas;
      const a = await x.agenteResponde(esquemaImplIA, {
        uso: 'pruebas', instrucciones: correccion ? 'prueba-error' : 'pruebas', permitidas: ['Read', 'Write', 'Edit', 'Grep', 'Glob', HERRAMIENTA_EJECUTAR],
        ...(sinPruebas ? { extra: { preparar_proyecto: PREPARAR_PROYECTO } } : {}),
      });
      const cambiados = await x.copias.cambiados(x.carpeta, base);
      const autorizados = patronesActivos(x.c, x.paso.id);
      const permitido = (f: string) => esArchivoDePrueba(f) || (sinPruebas && esArchivoDePreparacion(f)) || permitidoPorExcepcion(f, autorizados);
      const pruebas = cambiados.filter(esArchivoDePrueba);
      const preparacion = cambiados.filter((f) => !esArchivoDePrueba(f) && permitido(f));
      const otros = cambiados.filter((f) => !permitido(f));
      if (otros.length) { await x.copias.descartar(x.carpeta); return fallo(`Cambió archivos que no son pruebas (${otros.slice(0, 5).join(', ')}): en este paso solo van ${correccion ? 'la prueba que reproduce el error' : 'las pruebas de aceptación'}.`); }
      if (!pruebas.length) return fallo(`No escribió ${correccion ? 'la prueba que reproduce el error' : 'ninguna prueba de aceptación'} (archivos *.test.* o *.spec.*).`);
      const cfg = await x.config();
      if (!cfg.pruebas) {
        // Sin comando de pruebas no hay con qué comprobar que fallan: se deshace y el siguiente intento lo sabe.
        await x.copias.descartar(x.carpeta);
        return fallo('No dejó con qué correr las pruebas: falta en la raíz un package.json con el script "test" y el corredor de pruebas instalado (o un fabrica.json con "pruebas"). En este proyecto puedes crearlos en este paso.');
      }
      const r = await x.suite(cfg);
      if (r.codigo === 0) {
        await x.copias.descartar(x.carpeta);
        return fallo(correccion ? 'La prueba ya pasa sin la corrección: no reproduce el error.' : 'Las pruebas de aceptación ya pasan sin el cambio: no comprueban lo que pide la spec.');
      }
      const n = numeroDeCorrida(x.c.id);
      // La preparación va en su propio commit, antes de las pruebas; Desarrollo puede cambiarla después.
      if (preparacion.length) await x.copias.guardar(x.carpeta, `build: preparar el proyecto para las pruebas\n\n${preparacion.join(', ')}`, preparacion);
      const sha = await x.copias.guardar(x.carpeta, `${correccion ? `test: reproducir el error de la corrida ${n}` : `test: agregar las pruebas de aceptación de la corrida ${n}`}\n\n${a.resumen}`);
      if (!sha) return fallo('Las pruebas no quedaron en un commit.');
      return ok(a.resumen, { archivos: pruebas, commit: sha, cambios: { commitPrueba: sha, archivosPrueba: pruebas } });
    },

    /** Asley arma el plan técnico y elige quién de Desarrollo trabaja (datos, backend, frontend). */
    async plan(x) {
      const r = await x.agenteResponde(esquemaPlanIA, { uso: 'plan', instrucciones: 'plan', permitidas: LEER });
      const { ruta } = pasoDe(x.c);
      const conPaso = new Set(ruta.filter((p) => tipoDePaso(p) === 'impl').map((p) => p.agenteId));
      const especialistas = ORDEN_ESPECIALISTAS.filter((e) => r.especialistas.includes(e as never) && conPaso.has(e));
      const fuera = r.especialistas.filter((e) => !conPaso.has(e));
      if (!especialistas.length) return fallo(`El plan pide a ${fuera.map(nombre).join(' y ')}, pero la ruta de la corrida no tiene su paso.`);
      const aviso = fuera.length ? ` ${fuera.map(nombre).join(' y ')} no tiene paso en esta ruta.` : '';
      return ok(`${r.resumen} Trabajan: ${especialistas.map(nombre).join(', ')}.${aviso}`, { aporte: r.plan, cambios: { plan: r.plan, especialistas } });
    },

    /**
     * Desarrollo con la prueba primero. Fase 1 (una sola vez): la prueba, que debe fallar, en su
     * commit. Fase 2: el código hasta que pase toda la suite, sin tocar esa prueba, en otro commit.
     * A la segunda falla seguida escala a Opus (uso "escalado").
     */
    async impl(x) {
      const uso: UsoIA = x.c.intentosPaso >= 2 ? 'escalado' : 'implementacion';
      const permitidas = ['Read', 'Write', 'Edit', 'Grep', 'Glob', HERRAMIENTA_EJECUTAR];
      const n = numeroDeCorrida(x.c.id);
      const correccion = x.c.carrilId === 'correccion';
      // Nueva función: cada especialista del plan hace su parte; solo el último debe dejar la suite en verde.
      if (x.c.especialistas) return implPorPartes(x, uso, permitidas);
      // Ajuste y Corrección: el diseño de datos que sumó Juan va antes de la implementación.
      if (/-datos$/.test(x.paso.id)) return implDatos(x, uso, permitidas);
      let { commitPrueba, archivosPrueba } = x.c;
      const resumenes: string[] = [];
      if (!commitPrueba) {
        const base = await x.copias.cabeza(x.carpeta);
        const a = await x.agenteResponde(esquemaImplIA, { uso, instrucciones: 'impl-prueba', permitidas });
        const pruebas = (await x.copias.cambiados(x.carpeta, base)).filter(esArchivoDePrueba);
        if (!pruebas.length) { await x.copias.descartar(x.carpeta); return fallo('No escribió ninguna prueba (archivos *.test.* o *.spec.*): la prueba va primero.'); }
        const r = await x.suite(await x.config());
        if (r.codigo === 0) { await x.copias.descartar(x.carpeta); return fallo('La prueba nueva ya pasa sin el cambio: no comprueba lo que pide la spec.'); }
        const sha = await x.copias.guardar(x.carpeta, `test: agregar la prueba de la corrida ${n}\n\n${a.resumen}`);
        if (!sha) return fallo('La prueba no quedó en un commit.');
        commitPrueba = sha;
        archivosPrueba = pruebas;
        resumenes.push(a.resumen);
        // La prueba ya está en la rama: si el código falla, el reintento no la escribe de nuevo.
        x.c = { ...x.c, commitPrueba, archivosPrueba };
        guardarCorrida(x.c);
      }
      const b = await x.agenteResponde(esquemaImplIA, {
        uso, instrucciones: 'impl-codigo', permitidas,
        extra: { pruebas_nuevas: (archivosPrueba ?? []).join('\n'), ...(await pantallasDeReferencia(x)) },
      });
      const tocados = await x.copias.cambiados(x.carpeta, commitPrueba);
      const pruebasTocadas = tocados.filter((t) => archivosPrueba?.includes(t) && !permitidoPorExcepcion(t, patronesActivos(x.c, x.paso.id)));
      if (pruebasTocadas.length) {
        await x.copias.descartar(x.carpeta);
        return fallo(`Cambió las pruebas que escribió primero (${pruebasTocadas.join(', ')}): el paso se rechaza y se deshacen sus cambios.`);
      }
      const r = await x.suite(await x.config());
      if (r.codigo !== 0) return fallo(`La suite no pasa${r.agotado ? ' (se detuvo por tiempo)' : ''}:\n${cola(r.salida)}`);
      const cambiados = await x.copias.cambiados(x.carpeta, await x.copias.cabeza(x.carpeta));
      const sha = await x.copias.guardar(x.carpeta, `${correccion ? 'fix' : 'feat'}: implementar la corrida ${n}\n\n${b.resumen}`);
      if (!sha) {
        // Al volver (por ejemplo, después de que Brayan corrigió sus pruebas), el código puede ya cumplir.
        if (yaImplementado(x)) return ok(`${b.resumen} El código ya cumplía: no hizo falta cambiarlo.`, { cambios: { pendiente: undefined } });
        return fallo('No cambió ningún archivo: la suite pasa, pero no hay código nuevo.');
      }
      resumenes.push(b.resumen);
      return ok(resumenes.join(' '), { archivos: [...(archivosPrueba ?? []), ...cambiados], commit: sha, cambios: { commitPrueba, archivosPrueba, pendiente: undefined } });
    },

    /** Asley revisa el diff; si pide cambios, la corrida vuelve a Desarrollo con sus comentarios. */
    async revision(x) {
      const r = await x.agenteResponde(esquemaRevisionIA, { uso: 'revision', instrucciones: 'revision', permitidas: LEER, extra: { diff: await x.copias.diff(x.carpeta) } });
      return r.aprobado ? ok(r.resumen) : volver(r.comentarios || r.resumen, r.resumen);
    },

    /** La fábrica corre toda la suite en Docker; con la suite en verde, Brayan hace la revisión exploratoria. */
    async suite(x) {
      const salida = await x.suite(await x.config());
      if (salida.codigo !== 0) return volver(`La suite quedó en rojo${salida.agotado ? ' (se detuvo por tiempo)' : ''}:\n${cola(salida.salida)}`, 'La suite quedó en rojo.');
      const r = await x.agenteResponde(esquemaSuiteIA, {
        uso: 'suite', instrucciones: 'suite', permitidas: [...LEER, HERRAMIENTA_EJECUTAR],
        extra: { diff: await x.copias.diff(x.carpeta), salida_de_la_suite: cola(salida.salida) },
      });
      if (r.verde) return ok(r.resumen);
      const pruebas = x.c.archivosPrueba ?? [];
      // El error está en las pruebas de aceptación: Desarrollo no puede tocarlas, así que las corrige Brayan.
      if (r.enPruebas && pruebas.length) return corregirPruebas(x, pruebas, r.observaciones || r.resumen, r.resumen);
      return volver(r.observaciones || r.resumen, r.resumen);
    },

    /** Samuel revisa la seguridad del cambio; si encuentra algo, la corrida vuelve a Desarrollo con sus hallazgos. */
    async seguridad(x) {
      const r = await x.agenteResponde(esquemaSeguridadIA, { uso: 'seguridad', instrucciones: 'seguridad', permitidas: [...LEER, HERRAMIENTA_EJECUTAR], extra: { diff: await x.copias.diff(x.carpeta) } });
      return r.aprobado ? ok(r.resumen) : volver(r.hallazgos || r.resumen, r.resumen);
    },

    /** Luisa escribe el título y el resumen; la fábrica sube la rama y abre el PR hacia develop. */
    async pr(x) {
      const prs: PuertoPrs | null = deps.prs ?? null;
      const local = esRepoLocal(x.c.repo);
      if (!prs && !local) return fallo('Falta GITHUB_TOKEN_AGENTES en el .env: la fábrica no puede abrir el PR.');
      // Si un intento anterior ya tenía el PR escrito y falló GitHub, se reintenta solo GitHub.
      let borrador = x.c.prBorrador;
      if (!borrador) {
        const r = await x.agenteResponde(esquemaPrIA, { uso: 'pr', instrucciones: 'pr', permitidas: LEER, extra: { diff: await x.copias.diff(x.carpeta) } });
        const titulo = tituloDePr(r.titulo, x.c.carrilId === 'correccion');
        const pasos = (x.c.registro ?? []).filter((g) => g.resultado === 'ok')
          .map((g) => `- **${nombre(g.agenteId)}** ${accionDePaso(g.pasoId)}: ${g.resumen}${g.commit ? ` (\`${g.commit}\`)` : ''}`);
        const cuerpo = [
          r.resumen.trim(),
          `## ${x.c.carrilId === 'correccion' ? 'Error documentado' : 'Spec'}\n\n${x.c.spec?.trim() || '—'}`,
          ...(x.c.diseno ? [`## Diseño\n\n${x.c.diseno.trim()}${x.c.pantallas?.length ? `\n\nPantallas de Stitch (guardadas en la fábrica, no en el repositorio): ${x.c.pantallas.map((s) => s.titulo).join(', ')}.` : ''}`] : []),
          ...(x.c.plan ? [`## Plan técnico\n\n${x.c.plan.trim()}`] : []),
          `## Pasos de la corrida\n\n${pasos.join('\n') || '—'}`,
          ...((x.c.autorizaciones ?? []).some((z) => z.aprobada)
            ? [`## Excepciones autorizadas por Johan\n\n${(x.c.autorizaciones ?? []).filter((z) => z.aprobada).map((z) => `- **${accionDePaso(z.pasoId)}**: ${z.archivos.map((f) => `\`${f}\``).join(', ')}. ${z.motivo}`).join('\n')}`]
            : []),
          `---\nCorrida ${num(x.c)} de JT Factory · Petición: «${corto(x.p.texto, 200)}»`,
        ].join('\n\n');
        borrador = { titulo, cuerpo };
        x.c = { ...x.c, prBorrador: borrador };
        guardarCorrida(x.c);
      }
      const { titulo, cuerpo } = borrador;
      if (local) return entregarEnCarpeta(x, titulo);
      await x.copias.subir(x.carpeta, x.c.rama!);
      // También recorta un borrador guardado antes de este límite.
      const pr = await prs!.crear({ repo: x.c.repo!, rama: x.c.rama!, base: 'develop', titulo, cuerpo: limitarCuerpoPr(cuerpo) });
      deps.sincronizar?.();
      return ok(`Abrió el PR #${pr.numero}: ${titulo}`, { cambios: { prUrl: pr.url, prNumero: pr.numero, ci: 'pendiente', prBorrador: undefined } });
    },

    /** Un aporte de otra área (voz del cliente, legal, diseño, datos, seguridad…). */
    async aporte(x) {
      const permitidas = [...new Set(x.paso.herramientas.map((h) => (h === 'Bash' ? HERRAMIENTA_EJECUTAR : h)))];
      const conRepo = !!x.c.repo && !!deps.copias;
      const base = conRepo ? await x.copias.cabeza(x.carpeta) : null;
      const r = await x.agenteResponde(esquemaAporteIA, { uso: 'aporte', instrucciones: 'aporte', permitidas });
      if (!conRepo || !base) return ok(r.resumen, { aporte: r.aporte });
      const archivos = await x.copias.cambiados(x.carpeta, base);
      const sha = archivos.length ? await x.copias.guardar(x.carpeta, `chore: aporte de ${nombre(x.agente).toLowerCase()} en la corrida ${numeroDeCorrida(x.c.id)}\n\n${r.resumen}`) : null;
      return ok(r.resumen, { aporte: r.aporte, archivos, ...(sha ? { commit: sha } : {}) });
    },
  };

  return {
    trabajar,
    pasoDe,
    volumenDe,
  };
}

export type Trabajo = ReturnType<typeof crearTrabajo>;
