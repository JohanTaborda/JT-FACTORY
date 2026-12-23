// Caso de uso: los carriles (fase 11). Johan le pide algo a la oficina, nace la petición y su
// corrida, la cola decide cuándo trabaja, la fábrica prepara la copia del repositorio y Juan arma el
// brief. Si Juan tiene preguntas (o Johan pidió revisar el brief), la corrida espera a Johan. Cuando
// el brief sale, las áreas trabajan sus pasos (trabajo.ts) hasta el PR, y Johan decide si se fusiona.
import type { AccionDecision, ArchivoAdjunto, Brief, Carril, CarrilId, ConfigModelos, Corrida, Decision, CuerpoAccionBrief, Hallazgo, MensajeMundo, Peticion, PullRequest } from '@jt/shared';
import { AREA_CARRIL, carrilActivo, esRepoLocal, esquemaBriefIA, nombreDeRepo, numeroDeCorrida, rutaBaseDe } from '@jt/shared';
import { decisionDeHallazgo } from '../../domain/auditoria';
import { briefDeJuan, pedidoBrief, perfilDeTrabajo, sistemaDePaso } from '../../domain/carriles/brief';
import { planificarCola, retomarCorridas, siguienteIdCorrida } from '../../domain/carriles/cola';
import { rutaDeCorrida, tipoDePaso } from '../../domain/carriles/pasos';
import { rutaElegida } from '../../domain/carriles/ruta';
import { nombreSeguro, problemaDeAdjuntos, seccionAdjuntos, tipoDeAdjunto } from '../../domain/carriles/adjuntos';
import type { PuertoAdjuntos } from '../../ports/adjuntos';
import type { PuertoImportador } from '../../ports/importador';
import { cuerpoImportacion, LIMITES_ZIP, planImportacion, repoVacio, tituloImportacion } from '../../domain/carriles/zip';
import type { PrRemoto } from '../../domain/office/engine';
import type { PuertoContenedor } from '../../ports/contenedor';
import type { PuertoPrs } from '../../ports/git';
import { tokensQueCuentan } from '../../domain/ia/consumo';
import { extraerJson } from '../../domain/ia/json';
import { seleccionarMemorias } from '../../domain/ia/memorias';
import type { PuertoCopias } from '../../ports/copias';
import type { PuertoStitch } from '../../ports/stitch';
import type { PuertoArchivosCorrida } from '../../ports/archivos-corrida';
import { ErrorAccesoIA, type LlamadaIA, type PuertoIA } from '../../ports/modelo-ia';
import { AJUSTE_LOCALES, contadores, estadoContadores } from '../consultar-metricas';
import type { DepsOficina } from '../dependencias';
import type { Efecto } from '../despachar-decision';
import { crearRegistrarConsumo } from '../ia/consumo';
import type { MonitorClaude } from '../ia/monitor-claude';
import { AJUSTE_SEGUIDOS } from '../seguimiento-repos';
import { crearTrabajo, ESPERA_TOKEN } from './trabajo';

export { ESPERA_TOKEN };

/** Corridas trabajando a la vez (sección "Carriles y agentes"). */
const MAX_EN_CURSO = 2;
/** Turnos de Juan leyendo el repositorio antes de responder con el brief. */
const MAX_TURNOS_BRIEF = 30;
/** Edad desde la que se borra un adjunto que ninguna corrida abierta usa (por ejemplo, subido y sin pedido). */
const EDAD_ADJUNTO_HUERFANO_MS = 24 * 60 * 60 * 1000;
/** Cuántas corridas cerradas se leen para el id siguiente y la cola. */
const CERRADAS = 50;
export const ESPERA_FUSION = 'Espera a que fusiones o cierres su PR.';
export const ESPERA_FUSION_LOCAL = 'Espera a que fusiones su rama en develop, en tu carpeta local.';
/** Carriles cuyos pasos trabajan; Investigar y Campaña están en pausa (decisión de Johan) y esperan después del brief. */
const CARRILES_CONECTADOS: readonly string[] = ['ajuste', 'nueva_funcion', 'correccion'];
/** Carriles que cambian código: necesitan un repositorio. */
const CARRILES_CON_CODIGO: readonly string[] = ['ajuste', 'nueva_funcion', 'correccion'];
export const carrilEnPausa = (nombre: string) => `El carril ${nombre} está en pausa: la corrida espera después del brief.`;
export const SIN_DOCKER = 'Los pasos de las áreas necesitan Docker Desktop: ábrelo y reinicia la fábrica.';
export const SIN_TOKEN_AGENTES = 'Falta GITHUB_TOKEN_AGENTES en el .env: la fábrica no puede subir la rama ni abrir el PR.';

/** Un error que se le puede mostrar a Johan, con su código HTTP. */
export class ErrorCarriles extends Error {
  constructor(mensaje: string, public status = 400) {
    super(mensaje);
    this.name = 'ErrorCarriles';
  }
}

export interface PersonajeTrabajo { nombre: string; cargo: string; perfil: string }

export interface DepsCarriles extends DepsOficina {
  /** null sin CLAUDE_CODE_OAUTH_TOKEN. */
  ia: PuertoIA | null;
  monitor: Pick<MonitorClaude, 'disponible' | 'acceso' | 'marcarOk' | 'marcarInvalido'>;
  /** null sin CORRIDAS_DIR: no se aceptan pedidos con repositorio. */
  copias: PuertoCopias | null;
  carriles: Carril[];
  modelos: ConfigModelos;
  personajes: Record<string, PersonajeTrabajo>;
  /** Prompt base de trabajo (data/prompts/base-trabajo.txt). */
  promptTrabajo: string;
  /** Instrucciones del paso del brief (data/prompts/pasos/brief.txt). */
  instruccionesBrief: string;
  /** Carpeta vacía donde Juan trabaja cuando no hay repositorio (o no se pudo clonar). */
  carpetaSinRepo: string;
  /** Cambió lo que se sabe del token (Claude lo rechazó o volvió a responder). */
  alCambiarAcceso?: () => void;
  /** Docker para los comandos de los agentes; null si no se pudo usar (los pasos esperan). */
  contenedor?: PuertoContenedor | null;
  /** PRs con el token de escritura de los agentes; null sin GITHUB_TOKEN_AGENTES. */
  prs?: PuertoPrs | null;
  /** Instrucciones de los pasos (data/prompts/pasos/<nombre>.txt). */
  instruccionesPasos?: Record<string, string>;
  /** Consulta GitHub ahora (para que el PR recién abierto llegue a la bandeja sin esperar). */
  sincronizar?: () => void;
  /** Pasa un cambio de PR por el motor de la oficina (por ejemplo, el PR fusionado desde la bandeja). */
  procesarPr?: (pr: PrRemoto) => void;
  /** Stitch para las pantallas de Carolina; null sin STITCH_API_KEY (el diseño va solo en texto). */
  stitch?: PuertoStitch | null;
  /** Las imágenes del diseño, guardadas en la fábrica (data/corridas). */
  archivos?: PuertoArchivosCorrida | null;
  /** Antes de borrar la copia de una corrida: detiene su vista previa en la pantalla de Proyectos, si está abierta. */
  antesDeLimpiar?: (corridaId: string) => Promise<void>;
  /** Los adjuntos de las peticiones, guardados en la fábrica (data/corridas/adjuntos); null o ausente: no se aceptan. */
  adjuntos?: PuertoAdjuntos | null;
  /** Lee y extrae el ZIP de un proyecto (parte 5c). */
  importador?: PuertoImportador | null;
}

export interface PedidoOficina {
  /** El ZIP del proyecto ya subido (zipDelPedido). */
  zip?: ArchivoAdjunto;
  texto: string;
  modo: Peticion['modo'];
  carrilId?: CarrilId;
  repo?: string;
  revisar: boolean;
  /** Los adjuntos ya subidos y revisados (adjuntosDelPedido). */
  archivos?: ArchivoAdjunto[];
}

const TITULO_CORTO = 60;
const corto = (t: string) => (t.length > TITULO_CORTO ? `${t.slice(0, TITULO_CORTO - 1).trimEnd()}…` : t);

export function crearCarriles(deps: DepsCarriles) {
  const { almacen, publicador, reloj, alertas, nuevoId, ia, monitor, copias, carriles, modelos, personajes } = deps;
  const registrar = crearRegistrarConsumo(deps);
  /** Trabajos en marcha (para esperar en las pruebas y no lanzar dos veces la misma corrida). */
  const enMarcha = new Map<string, Promise<void>>();
  /** Lo que hace cada persona ahora, por id: la burbuja de la escena (sin corrida: la revisión de Auditoría). */
  const ocupados = new Map<string, { texto: string; corridaId: string | null }>();
  /** Lugares de trabajo reservados por algo que no es una corrida (la revisión de Martín). */
  let reservados = 0;

  const nombres = Object.fromEntries(Object.entries(personajes).map(([id, p]) => [id, p.nombre]));
  const carrilDe = (id: CarrilId) => carriles.find((c) => c.id === id);
  const seguidos = () => almacen.leerAjuste<string[]>(AJUSTE_SEGUIDOS) ?? [];
  /** Las carpetas locales registradas: "local:<nombre>" → ruta en el PC. */
  const locales = () => almacen.leerAjuste<Record<string, string>>(AJUSTE_LOCALES) ?? {};
  const num = (c: Pick<Corrida, 'id'>) => `#${numeroDeCorrida(c.id)}`;

  const publicarMetricas = () => publicador.publicar({ tipo: 'metricas.actualizadas', ...contadores(almacen, reloj.ahora(), alertas) });
  const guardarCorrida = (c: Corrida, extra: { peticiones?: Peticion[]; decisiones?: Decision[] } = {}, evento?: string) => {
    almacen.guardar({ corridas: [c], ...extra, eventos: evento ? [{ tipo: evento, payload: { id: c.id, estado: c.estado, pasoActual: c.pasoActual }, fecha: reloj.ahora() }] : [] });
    publicador.publicar({ tipo: 'corrida.actualizada', corrida: c });
    for (const p of extra.peticiones ?? []) publicador.publicar({ tipo: 'peticion.actualizada', peticion: p });
  };
  /** Un hito de la Actividad (y su notificación en la escena). */
  const hito = (areaId: Decision['areaOrigenId'], texto: string, etiqueta?: 'IMPORTANTE') => {
    almacen.guardar({ actividad: [{ id: `a-${nuevoId()}`, fecha: reloj.ahora(), areaId, texto, ...(etiqueta ? { etiqueta } : {}) }] });
    const m: MensajeMundo = etiqueta ? { tipo: 'notificacion', areaId, texto, etiqueta } : { tipo: 'notificacion', areaId, texto };
    publicador.publicar(m);
  };
  const ponerOcupado = (id: string, texto: string | null, corridaId: string | null) => {
    if (texto) ocupados.set(id, { texto, corridaId }); else ocupados.delete(id);
    publicador.publicar({ tipo: 'personaje.estado', id, estado: texto ? 'trabajando' : 'inactivo' });
    publicador.publicar({ tipo: 'personaje.ahora', id, ahora: texto, corridaId });
  };

  const trabajo = crearTrabajo({
    deps,
    llamar: (l) => llamar(l), guardarCorrida, hito, ponerOcupado, publicarMetricas,
  });

  /** Por qué el paso actual todavía no se puede ejecutar; null si se puede. */
  const pasoPendiente = (c: Corrida): string | null => {
    if (c.pasoActual >= 1) {
      if (!CARRILES_CONECTADOS.includes(c.carrilId)) return carrilEnPausa(carriles.find((x) => x.id === c.carrilId)?.nombre ?? c.carrilId);
      const tipo = trabajo.pasoDe(c).paso ? tipoDePaso(trabajo.pasoDe(c).paso!) : null;
      if (tipo === 'fusion') return esRepoLocal(c.repo) ? ESPERA_FUSION_LOCAL : ESPERA_FUSION;
      if (!deps.contenedor && c.repo) return SIN_DOCKER;
      if (tipo === 'pr' && !deps.prs && !esRepoLocal(c.repo)) return SIN_TOKEN_AGENTES;
    }
    const d = monitor.disponible();
    if (!d.ok) return d.motivo;
    return monitor.acceso()?.estado === 'invalido' ? ESPERA_TOKEN : null;
  };

  /** Una llamada a Claude: registra el consumo y vigila el token. */
  async function llamar(llamada: LlamadaIA) {
    if (!ia) throw new Error('La IA no está conectada.');
    try {
      const r = await ia.responder(llamada);
      registrar(llamada, r.consumo);
      if (monitor.acceso()?.estado !== 'ok') { monitor.marcarOk(); deps.alCambiarAcceso?.(); }
      return { texto: r.texto, tokens: r.consumo.reduce((s, x) => s + tokensQueCuentan(x), 0) };
    } catch (e) {
      if (e instanceof ErrorAccesoIA) { monitor.marcarInvalido(e.message); deps.alCambiarAcceso?.(); }
      throw e;
    }
  }

  /** El brief sale hacia el área: la corrida queda lista para su segundo paso. */
  const briefEnviado = (c: Corrida): Corrida => ({ ...c, estado: 'en_cola', pasoActual: 1, intentosPaso: 0, error: undefined, motivoEspera: undefined });

  /** Juan lleva el brief a la entrega del área del segundo paso y vuelve a su puesto. */
  function llevarBrief(c: Corrida, brief: Brief) {
    const carril = carrilDe(brief.carrilId);
    const destino = carril ? rutaDeCorrida(carril, brief)[1] : undefined;
    if (destino && destino.areaId !== 'gerencia') publicador.publicar({ tipo: 'personaje.mover', id: 'juan', origenAreaId: 'gerencia', destinoAreaId: destino.areaId });
    return c;
  }

  /** La tarjeta de la bandeja cuando el brief espera a Johan (preguntas o revisión). */
  function decisionDelBrief(p: Peticion, c: Corrida, brief: Brief): Decision {
    const enRevision = brief.estado === 'en_revision';
    const n = brief.preguntas.length;
    // Cancelar corrida descarta la petición si el brief no sirve (otro repositorio, pedido equivocado).
    const cancelar = { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' as const };
    const opciones: Decision['opciones'] = enRevision
      ? [{ id: 'responder', texto: 'Revisar brief', accion: 'responder_brief' }, cancelar]
      : [{ id: 'responder', texto: 'Responder', accion: 'responder_brief' }, { id: 'supuestos', texto: 'Seguir con supuestos', accion: 'seguir_con_supuestos' }, cancelar];
    return {
      id: `d-${nuevoId()}`, tipo: 'preguntas_brief', areaOrigenId: 'gerencia', corridaId: c.id, prioridad: 'media', estado: 'pendiente', creada: reloj.ahora(),
      titulo: enRevision ? `Revisa el brief de Juan: «${corto(p.texto)}»` : `Juan tiene ${n} ${n === 1 ? 'pregunta' : 'preguntas'} sobre «${corto(p.texto)}»`,
      contexto: enRevision
        ? `Pediste revisar el brief antes de enviarlo. La corrida ${num(c)} espera.`
        : `La corrida ${num(c)} espera tus respuestas antes del segundo paso.`,
      opciones,
    };
  }

  /** Paso 0: la fábrica prepara la copia y Juan arma el brief. */
  async function armarBrief(inicial: Corrida) {
    let c = inicial;
    const p = c.peticionId ? almacen.leerPeticion(c.peticionId) : null;
    if (!p) {
      guardarCorrida({ ...c, estado: 'fallida', fin: reloj.ahora(), error: 'La petición de esta corrida no existe.' }, {}, 'corrida.fallida');
      return;
    }
    ponerOcupado('juan', `Arma el brief de «${corto(p.texto)}»`, c.id);
    try {
      // La copia del repositorio: si no se puede clonar, Juan trabaja solo con la petición.
      let carpeta = deps.carpetaSinRepo;
      let repositorio: { nombre: string; clonado: boolean } | undefined;
      const repo = c.repo;
      if (repo && copias) {
        try {
          carpeta = await copias.preparar(repo, c.carpeta ?? copias.carpetaDe(repo, c.id, p.texto));
          repositorio = { nombre: repo, clonado: true };
          if (c.carpeta !== carpeta) { c = { ...c, carpeta }; guardarCorrida(c); }
        } catch (e) {
          carpeta = deps.carpetaSinRepo;
          repositorio = { nombre: repo, clonado: false };
          hito('gerencia', `Corrida ${num(c)}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }

      // Con ZIP: primero se importa al repositorio vacío por PR; el brief espera esa fusión.
      if (p.zip && !c.importada) {
        if (!repositorio?.clonado) throw new Error(`No se pudo clonar ${repo} para importar el ZIP.`);
        const problema = await importarZip(c, p, carpeta);
        if (problema) {
          guardarCorrida({ ...c, estado: 'fallida', error: problema, fin: reloj.ahora() }, {}, 'corrida.fallida');
          hito('gerencia', `Corrida ${num(c)}: ${problema}`, 'IMPORTANTE');
        }
        return;
      }

      // Los adjuntos de Johan van a la copia (.fabrica/adjuntos); si no se pueden copiar, Juan lo sabe.
      let adjuntos: string | undefined;
      if (p.archivos.length) {
        let en: string | null = null;
        if (repositorio?.clonado && deps.adjuntos) {
          en = await deps.adjuntos.copiarALaCopia(p.archivos, carpeta).catch((e) => {
            hito('gerencia', `Corrida ${num(c)}: no se pudieron copiar los adjuntos (${e instanceof Error ? e.message : String(e)}).`);
            return null;
          });
        }
        adjuntos = seccionAdjuntos(p.archivos, en);
      }

      const juan = personajes.juan;
      const paso = carrilDe(c.carrilId)?.pasos[0];
      const memorias = seleccionarMemorias(almacen.leerMemorias('juan'), 'juan', modelos.presupuesto.maxMemorias).map((m) => m.contenido);
      const llamada: LlamadaIA = {
        uso: 'brief', personajeId: 'juan', modelo: modelos.usos.brief,
        sistema: sistemaDePaso({ base: deps.promptTrabajo, nombre: juan.nombre, cargo: juan.cargo, trabajo: perfilDeTrabajo(juan.perfil), instrucciones: deps.instruccionesBrief }),
        mensaje: pedidoBrief({ peticion: p, carriles: carriles.filter(carrilActivo), repositorio, memorias, nombres, adjuntos }),
        herramientas: { permitidas: paso?.herramientas ?? ['Read', 'Grep', 'Glob'], carpeta, maxTurnos: MAX_TURNOS_BRIEF },
      };

      // La respuesta debe ser el JSON del brief; si no, se le pide una vez más con el error.
      let tokens = 0;
      let r = await llamar(llamada);
      tokens += r.tokens;
      let v = esquemaBriefIA.safeParse(extraerJson(r.texto));
      if (!v.success) {
        const problema = v.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'respuesta'}: ${i.message}`).join('; ');
        r = await llamar({ ...llamada, mensaje: `${llamada.mensaje}\n\nTu respuesta anterior no cumplía el formato (${problema}). Responde solo con el JSON que pide <salida>, sin texto antes ni después.` });
        tokens += r.tokens;
        v = esquemaBriefIA.safeParse(extraerJson(r.texto));
      }
      c = { ...c, tokens: c.tokens + tokens };
      if (!v.success) throw new Error('Juan no respondió con el formato del brief dos veces seguidas.');

      const brief = briefDeJuan(v.data, { peticion: p, carriles: carriles.filter(carrilActivo) });
      const peticion: Peticion = { ...p, carrilId: brief.carrilId, areaDestinoId: brief.areaId, brief, estado: 'en_curso' };
      c = { ...c, carrilId: brief.carrilId };
      const nombreCarril = carrilDe(brief.carrilId)?.nombre ?? brief.carrilId;
      if (brief.estado === 'enviado') {
        guardarCorrida(briefEnviado(c), { peticiones: [peticion] }, 'corrida.brief_enviado');
        llevarBrief(c, brief);
        hito('gerencia', `Juan armó el brief de la corrida ${num(c)} (${nombreCarril}) y lo envió: «${corto(p.texto)}».`);
      } else {
        const d = decisionDelBrief(peticion, c, brief);
        guardarCorrida({ ...c, estado: 'esperando_aprobacion', intentosPaso: 0, error: undefined, motivoEspera: undefined }, { peticiones: [peticion], decisiones: [d] }, 'corrida.brief_espera');
        publicador.publicar({ tipo: 'decision.nueva', decision: d });
        hito('gerencia', `Juan armó el brief de la corrida ${num(c)} (${nombreCarril}): ${brief.estado === 'en_revision' ? 'espera tu revisión' : 'tiene preguntas para ti'}.`);
      }
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      if (e instanceof ErrorAccesoIA) {
        // El token no sirve: la corrida espera en la cola (sin gastar intentos) hasta que vuelva.
        guardarCorrida({ ...c, estado: 'en_cola', error, motivoEspera: ESPERA_TOKEN }, {}, 'corrida.sin_acceso');
      } else {
        const intentosPaso = c.intentosPaso + 1;
        if (intentosPaso >= alertas.reintentosMax) {
          guardarCorrida({ ...c, estado: 'fallida', intentosPaso, error, fin: reloj.ahora() }, {}, 'corrida.fallida');
          hito('gerencia', `Corrida ${num(c)} fallida en el brief de Juan tras ${intentosPaso} intentos: ${error}`, 'IMPORTANTE');
        } else {
          guardarCorrida({ ...c, estado: 'en_cola', intentosPaso, error }, {}, 'corrida.reintento');
        }
      }
    } finally {
      ponerOcupado('juan', null, null);
      publicarMetricas();
    }
  }

  /**
   * Importa el ZIP de la petición: lo que permite el plan va a una rama nueva desde develop, en un
   * commit, y la fábrica abre el PR de importación. Devuelve el motivo si no se puede importar (un
   * repositorio con código o un ZIP que no sirve); los fallos de red o de GitHub se reintentan.
   */
  async function importarZip(c: Corrida, p: Peticion, carpeta: string): Promise<string | null> {
    const zip = p.zip!;
    if (!deps.importador || !deps.adjuntos || !deps.prs || !copias) return 'Para importar un ZIP falta GITHUB_TOKEN_AGENTES en el .env.';
    const datos = await deps.adjuntos.datos(zip.id ?? '');
    if (!datos) return `El ZIP «${zip.nombre}» ya no está en la fábrica: vuelve a pedirlo con el ZIP.`;
    const raiz = await deps.importador.raiz(carpeta);
    if (!repoVacio(raiz)) return `El repositorio ${c.repo} no está vacío: el ZIP solo se importa en un repositorio recién creado (con README y develop).`;
    const { entradas, enlaces } = deps.importador.leer(datos);
    const plan = planImportacion(entradas, enlaces);
    if ('error' in plan) return plan.error;
    const rama = `feature/corrida-${numeroDeCorrida(c.id)}-importar`;
    const titulo = tituloImportacion(zip.nombre);
    await copias.rama(carpeta, rama);
    await deps.importador.extraer(datos, plan, carpeta);
    await copias.guardar(carpeta, `${titulo}\n\n${plan.incluir.length} archivos; ${plan.excluidos.length} quedaron fuera.`);
    await copias.subir(carpeta, rama);
    const pr = await deps.prs.crear({ repo: c.repo!, rama, base: 'develop', titulo, cuerpo: cuerpoImportacion(zip.nombre, numeroDeCorrida(c.id), plan) });
    deps.sincronizar?.();
    guardarCorrida({
      ...c, carpeta, rama, estado: 'esperando_aprobacion', intentosPaso: 0, error: undefined,
      importacion: { prNumero: pr.numero, prUrl: pr.url, rama }, motivoEspera: `Esperando que fusiones la importación (PR #${pr.numero}).`,
    }, {}, 'corrida.importacion');
    hito('gerencia', `La corrida ${num(c)} abrió el PR #${pr.numero} para importar «${zip.nombre}» (${plan.excluidos.length} archivos quedaron fuera). Al fusionarlo, sigue el brief.`, 'IMPORTANTE');
    return null;
  }

  /** El PR de importación cambió: fusionado, la corrida sigue con el brief; cerrado, queda cancelada. */
  function alCambiarImportacion(c: Corrida, pr: PullRequest) {
    if (pr.estado === 'fusionado') {
      // La copia quedó en la rama de importación: se borra y el brief vuelve a clonar develop.
      const carpeta = c.carpeta;
      guardarCorrida({ ...c, importada: true, estado: 'en_cola', rama: undefined, motivoEspera: undefined }, {}, 'corrida.importada');
      hito('gerencia', `Se fusionó la importación de la corrida ${num(c)}: Juan arma el brief.`);
      void (async () => {
        if (carpeta && copias) await copias.borrar(carpeta).catch(() => {});
        bombear();
      })();
    } else if (pr.estado === 'cerrado') {
      guardarCorrida({ ...c, estado: 'cancelada', fin: reloj.ahora(), motivoEspera: undefined }, {}, 'corrida.cancelada');
      hito('gerencia', `La corrida ${num(c)} se cerró: su PR de importación #${pr.numero} se cerró sin fusionar.`);
      void cerrarCorrida(c, false, pr);
    }
  }

  /** Revisa la cola: arranca lo que puede y anota por qué esperan las demás. */
  function bombear() {
    const ahora = reloj.ahora();
    const corridas = almacen.leerCorridas(CERRADAS);
    const enPausa = estadoContadores(almacen, ahora, alertas).consumo.carrilesEnPausa;
    const plan = planificarCola(corridas, ahora, { maxEnCurso: MAX_EN_CURSO, carriles, enPausa, pasoPendiente, ocupadosFuera: reservados });
    for (const [id, motivo] of Object.entries(plan.esperas)) {
      const c = corridas.find((x) => x.id === id)!;
      guardarCorrida({ ...c, motivoEspera: motivo });
    }
    for (const id of plan.iniciar) {
      const c0 = corridas.find((x) => x.id === id)!;
      if (enMarcha.has(id)) continue;
      const c: Corrida = { ...c0, estado: 'en_curso', arranque: c0.arranque ?? ahora, motivoEspera: undefined };
      guardarCorrida(c, {}, 'corrida.en_curso');
      const tarea = (c.pasoActual === 0 ? armarBrief(c) : trabajo.trabajar(c)).finally(() => { enMarcha.delete(id); bombear(); });
      enMarcha.set(id, tarea);
    }
    if (plan.iniciar.length) publicarMetricas();
  }

  /** La corrida de una tarjeta. */
  const corridaDe = (d: Decision) => (d.corridaId ? almacen.leerCorridas(CERRADAS).find((x) => x.id === d.corridaId) : undefined);

  /** Borra la copia y el volumen de node_modules de una corrida cerrada. */
  /** Borra la copia y el volumen de una corrida cerrada; si la copia está en uso, se reintenta al arrancar. */
  /** Los ids de los adjuntos de la petición de una corrida. */
  const idsDeAdjuntos = (c: Corrida) => {
    const p = c.peticionId ? almacen.leerPeticion(c.peticionId) : null;
    return [...(p?.archivos ?? []), ...(p?.zip ? [p.zip] : [])].flatMap((a) => (a.id ? [a.id] : []));
  };

  async function limpiar(c: Corrida) {
    // La vista previa de la corrida usa su copia y su volumen: se detiene antes de borrarlos.
    await deps.antesDeLimpiar?.(c.id).catch(() => {});
    // El volumen va primero: si una vista previa abierta a mano lo usa, Docker no lo borra y la copia tampoco.
    await deps.contenedor?.borrarVolumen(trabajo.volumenDe(c)).catch(() => {});
    try {
      if (c.carpeta && copias) await copias.borrar(c.carpeta);
    } catch (e) {
      hito('gerencia', `No se pudo borrar la copia de la corrida ${num(c)} (se reintenta al arrancar la fábrica): ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    const ids = idsDeAdjuntos(c);
    if (ids.length) await deps.adjuntos?.borrar(ids).catch(() => {});
    const actual = almacen.leerCorridas(CERRADAS).find((x) => x.id === c.id);
    if (actual) guardarCorrida({ ...actual, limpia: true }, {}, 'corrida.limpia');
  }

  /** Después de fusionar o cerrar el PR: limpieza, carpeta proyecto al día o rama borrada. */
  async function cerrarCorrida(c: Corrida, fusionado: boolean, pr?: PullRequest) {
    if (c.hallazgoId) cerrarHallazgo(c, fusionado, pr);
    await limpiar(c);
    if (fusionado && c.repo && copias) {
      const r = await copias.actualizarProyecto(c.repo).catch((e) => e instanceof Error ? e : new Error(String(e)));
      const nombreRepo = nombreDeRepo(c.repo);
      if (r === 'sucio') hito('gerencia', `La carpeta proyecto de ${nombreRepo} tiene cambios tuyos o está en otra rama: no se actualizó.`);
      else if (r instanceof Error) hito('gerencia', `No se pudo actualizar la carpeta proyecto de ${nombreRepo}: ${r.message}`);
    }
    if (!fusionado && pr && c.repo && deps.prs) await deps.prs.borrarRama(c.repo, pr.rama).catch(() => {});
  }

  /** El hallazgo de una Corrección: corregido si su PR se fusionó; si no, vuelve a la bandeja. */
  function cerrarHallazgo(c: Corrida, fusionado: boolean, pr?: PullRequest) {
    const h = almacen.leerHallazgos().find((x) => x.id === c.hallazgoId);
    if (!h || h.estado !== 'aprobado' || h.corridaId !== c.id) return;
    const ahora = reloj.ahora();
    if (fusionado) {
      const corregido: Hallazgo = { ...h, estado: 'corregido', motivoCierre: `Corregido por la corrida ${num(c)}${pr ? ` (PR #${pr.numero})` : ''}.` };
      almacen.guardar({ hallazgos: [corregido] });
      publicador.publicar({ tipo: 'hallazgo.actualizado', hallazgo: corregido });
      return;
    }
    const { corridaId: _, ...resto } = h;
    const nuevo: Hallazgo = { ...resto, estado: 'nuevo' };
    const d = decisionDeHallazgo(nuevo, `d-${nuevoId()}`, ahora);
    almacen.guardar({ hallazgos: [nuevo], decisiones: [d] });
    publicador.publicar({ tipo: 'hallazgo.actualizado', hallazgo: nuevo });
    publicador.publicar({ tipo: 'decision.nueva', decision: d });
    hito('auditoria', `La corrección de «${corto(h.titulo)}» se cerró sin fusionar: el hallazgo vuelve a la bandeja.`);
  }

  /**
   * Johan aprobó un hallazgo: nacen una petición y su corrida de Corrección, que arranca en la prueba
   * de Brayan (el hallazgo ya es el error documentado y la aprobación ya ocurrió).
   */
  function corregirHallazgo(h: Hallazgo): { peticion: Peticion; corrida: Corrida } {
    const repo = [...seguidos(), ...Object.keys(locales())].find((r) => r.toLowerCase() === h.repo.toLowerCase());
    if (!repo) throw new ErrorCarriles(`El repositorio ${h.repo} no está en el seguimiento de la fábrica: agrégalo para corregir este hallazgo.`);
    if (!copias) throw new ErrorCarriles('Falta CORRIDAS_DIR en el .env: la fábrica no tiene dónde clonar el repositorio.', 503);
    const carril = carrilDe('correccion');
    if (!carril) throw new ErrorCarriles('El carril Corrección no está en data/carriles.json.', 503);
    const ruta = rutaBaseDe(carril);
    const inicio = ruta.findIndex((p) => tipoDePaso(p) === 'pruebas');
    if (inicio < 0) throw new ErrorCarriles('El carril Corrección no tiene el paso de la prueba que reproduce el error.', 503);
    const ahora = reloj.ahora();
    const donde = h.archivo ? `\n<archivo>${h.archivo}${h.linea ? `:${h.linea}` : ''}</archivo>` : '';
    const brief: Brief = {
      carrilId: 'correccion', areaId: AREA_CARRIL.correccion, motivo: `Hallazgo de Auditoría (${h.origen === 'sentry' ? 'Sentry' : 'revisión de Martín'}) aprobado por Johan.`,
      prompt: `<hallazgo>\n<titulo>${h.titulo}</titulo>\n<severidad>${h.severidad}</severidad>${donde}\n<detalle>\n${h.detalle}\n</detalle>\n</hallazgo>`,
      ruta: ruta.map((p) => ({ pasoId: p.id, origen: 'base' as const })), supuestos: [], preguntas: [], estado: 'enviado', version: 1,
    };
    const peticion: Peticion = {
      id: `p-${nuevoId()}`, texto: `Corregir: ${h.titulo}`, modo: 'ajuste', archivos: [], repo, carrilId: 'correccion', areaDestinoId: AREA_CARRIL.correccion,
      estado: 'en_curso', fecha: ahora, carrilElegido: true, revisar: false, brief,
    };
    const corrida: Corrida = {
      id: siguienteIdCorrida(almacen.leerCorridas(CERRADAS)), carrilId: 'correccion', peticionId: peticion.id, hallazgoId: h.id, repo,
      pasoActual: inicio, intentosPaso: 0, estado: 'en_cola', tokens: 0, inicio: ahora, spec: h.detalle, especialista: h.especialista ?? 'johnatan',
    };
    const aprobado: Hallazgo = { ...h, estado: 'aprobado', corridaId: corrida.id };
    almacen.guardar({ hallazgos: [aprobado] });
    guardarCorrida(corrida, { peticiones: [peticion] }, 'peticion.recibida');
    publicador.publicar({ tipo: 'hallazgo.actualizado', hallazgo: aprobado });
    hito('auditoria', `Aprobaste la corrección de «${corto(h.titulo)}»: corrida ${num(corrida)} en cola para la prueba de Brayan.`);
    bombear();
    return { peticion, corrida };
  }

  /** Johan descarta un hallazgo (con su motivo, si lo da): deja de contar y no se vuelve a reportar. */
  function descartarHallazgo(h: Hallazgo, motivo?: string): Hallazgo {
    const descartado: Hallazgo = { ...h, estado: 'descartado', motivoCierre: motivo || 'Descartado por Johan.' };
    almacen.guardar({ hallazgos: [descartado] });
    publicador.publicar({ tipo: 'hallazgo.actualizado', hallazgo: descartado });
    return descartado;
  }

  /** El hallazgo de una tarjeta, si todavía espera a Johan. */
  function hallazgoPendiente(id: string | undefined): Hallazgo {
    const h = almacen.leerHallazgos().find((x) => x.id === id);
    if (!h) throw new Error('El hallazgo ya no está en la fábrica.');
    if (h.estado !== 'nuevo' && h.estado !== 'por_confirmar') throw new Error('El hallazgo ya se decidió.');
    return h;
  }

  /** Cierra las tarjetas pendientes de una corrida porque su condición desapareció (con el motivo). */
  function cerrarTarjetas(corridaId: string, resultado: string) {
    const ahora = reloj.ahora();
    for (const d of almacen.leerDecisiones().filter((x) => x.estado === 'pendiente' && x.corridaId === corridaId)) {
      almacen.guardar({ decisiones: [{ ...d, estado: 'cerrada', resueltaEn: ahora, resultado }] });
      publicador.publicar({ tipo: 'decision.resuelta', id: d.id, estado: 'cerrada', resultado, resueltaEn: ahora });
    }
  }

  /** El brief sale con los cambios de Johan (respuestas o prompt editado). */
  function enviarBrief(p: Peticion, c: Corrida, cambios: Partial<Brief>) {
    const brief: Brief = { ...p.brief!, ...cambios, estado: 'enviado' };
    guardarCorrida(briefEnviado(c), { peticiones: [{ ...p, brief, estado: 'en_curso' }] }, 'corrida.brief_enviado');
    llevarBrief(c, brief);
    hito('gerencia', `El brief v${brief.version} de la corrida ${num(c)} salió hacia el área: «${corto(p.texto)}».`);
  }

  /** La petición con su corrida, si el brief espera a Johan. */
  function briefPendiente(peticionId: string, esperado?: Brief['estado']) {
    const p = almacen.leerPeticion(peticionId);
    if (!p) throw new ErrorCarriles('La petición no existe.', 404);
    const c = almacen.leerCorridas(CERRADAS).find((x) => x.peticionId === p.id);
    if (!p.brief || !c || p.brief.estado === 'enviado' || c.estado !== 'esperando_aprobacion') {
      throw new ErrorCarriles('El brief de esta petición ya salió hacia el área.', 409);
    }
    if (esperado && p.brief.estado !== esperado) {
      throw new ErrorCarriles(esperado === 'en_revision' ? 'Este brief no está en revisión: responde las preguntas de Juan.' : 'Este brief no tiene preguntas: revísalo y envíalo.', 409);
    }
    return { p, c };
  }

  return {
    /** Los repositorios para elegir en "Pedirle algo": los que sigue la fábrica y las carpetas locales. */
    repos: () => [...seguidos(), ...Object.keys(locales())],

    /** Una imagen del diseño de Carolina, guardada en la fábrica. */
    pantalla: async (corridaId: string, archivo: string) => (deps.archivos ? deps.archivos.leer(corridaId, archivo) : null),

    /**
     * Johan sube un adjunto antes de enviar el pedido. Se acepta por su contenido (imagen, PDF o
     * texto), hasta 10 MB, y se guarda con un nombre seguro; el pedido lo usa por su id.
     */
    async subirAdjunto(nombre: string, datos: Uint8Array): Promise<ArchivoAdjunto & { id: string }> {
      if (!deps.adjuntos) throw new ErrorCarriles('La fábrica no tiene dónde guardar los adjuntos.', 503);
      const limpio = nombreSeguro(nombre, []);
      const problema = problemaDeAdjuntos([{ nombre: limpio, tamano: datos.length }]);
      if (problema) throw new ErrorCarriles(problema, datos.length ? 413 : 400);
      const tipo = tipoDeAdjunto(limpio, datos);
      if (!tipo) throw new ErrorCarriles(`«${limpio}» no se puede adjuntar: solo imágenes (PNG, JPG, GIF, WebP), PDF y texto (txt, md, csv, json, log…).`, 415);
      const adjunto = { nombre: limpio, tipo, tamano: datos.length };
      return { id: await deps.adjuntos.guardar(adjunto, datos), ...adjunto };
    },

    /** El ZIP del proyecto, subido antes del pedido: se revisa entero (rutas, enlaces y tamaño) antes de guardarlo. */
    async subirZip(nombre: string, datos: Uint8Array): Promise<ArchivoAdjunto & { id: string }> {
      if (!deps.adjuntos || !deps.importador) throw new ErrorCarriles('La fábrica no tiene dónde guardar el ZIP.', 503);
      const limpio = nombreSeguro(nombre, []);
      if (!/\.zip$/i.test(limpio)) throw new ErrorCarriles(`«${limpio}» no es un .zip.`, 415);
      if (datos.length > LIMITES_ZIP.maxZip) throw new ErrorCarriles('El ZIP pesa más de 100 MB, el máximo.', 413);
      let leido: ReturnType<PuertoImportador['leer']>;
      try {
        leido = deps.importador.leer(datos);
      } catch (e) {
        throw new ErrorCarriles(e instanceof Error ? e.message : String(e));
      }
      const plan = planImportacion(leido.entradas, leido.enlaces);
      if ('error' in plan) throw new ErrorCarriles(plan.error);
      const adjunto = { nombre: limpio, tipo: 'application/zip', tamano: datos.length };
      return { id: await deps.adjuntos.guardar(adjunto, datos), ...adjunto };
    },

    /** El ZIP del pedido por su id. */
    async zipDelPedido(id: string): Promise<ArchivoAdjunto> {
      const a = deps.adjuntos ? await deps.adjuntos.leer(id) : null;
      if (!a || a.tipo !== 'application/zip') throw new ErrorCarriles('El ZIP ya no está en la fábrica: vuelve a adjuntarlo.', 400);
      return a;
    },

    /** Los adjuntos del pedido por su id: que existan, que quepan y con nombres sin repetir. */
    async adjuntosDelPedido(ids: string[]): Promise<ArchivoAdjunto[]> {
      if (!ids.length) return [];
      if (!deps.adjuntos) throw new ErrorCarriles('La fábrica no tiene dónde guardar los adjuntos.', 503);
      const archivos: ArchivoAdjunto[] = [];
      for (const id of [...new Set(ids)]) {
        const a = await deps.adjuntos.leer(id);
        if (!a) throw new ErrorCarriles('Un adjunto ya no está en la fábrica: vuelve a adjuntarlo.', 400);
        archivos.push({ ...a, nombre: nombreSeguro(a.nombre, archivos.map((x) => x.nombre)) });
      }
      const problema = problemaDeAdjuntos(archivos);
      if (problema) throw new ErrorCarriles(problema, 413);
      return archivos;
    },

    /** Johan le pide algo a la oficina: nacen la petición y su corrida, y la cola decide. */
    recibir(pedido: PedidoOficina): { peticion: Peticion; corrida: Corrida } {
      const texto = pedido.texto.trim();
      if (!texto) throw new ErrorCarriles('Escribe qué necesitas.');
      let repo = pedido.repo;
      if (repo) {
        repo = [...seguidos(), ...Object.keys(locales())].find((r) => r.toLowerCase() === repo!.toLowerCase());
        if (!repo) throw new ErrorCarriles(`El repositorio ${pedido.repo} no está en el seguimiento de la fábrica.`);
        if (!copias) throw new ErrorCarriles('Falta CORRIDAS_DIR en el .env: la fábrica no tiene dónde clonar el repositorio.', 503);
      }
      if (pedido.zip) {
        if (!repo || esRepoLocal(repo)) throw new ErrorCarriles('El ZIP se importa a un repositorio de GitHub vacío (con README y develop): elígelo en la lista.');
        if (!deps.prs || !deps.importador) throw new ErrorCarriles('Para importar un ZIP falta GITHUB_TOKEN_AGENTES en el .env.', 503);
      }
      const carrilId = pedido.carrilId ?? (pedido.modo === 'ajuste' ? 'ajuste' : 'nueva_funcion');
      const carril = carriles.find((x) => x.id === carrilId);
      if (carril && !carrilActivo(carril)) throw new ErrorCarriles(`El carril ${carril.nombre} está en pausa: sus áreas no participan en las corridas por ahora.`);
      // Los carriles que cambian código trabajan sobre un repositorio (la fábrica no crea repositorios).
      if (!repo && CARRILES_CON_CODIGO.includes(carrilId)) {
        throw new ErrorCarriles(pedido.modo === 'ajuste' ? 'Elige el repositorio que hay que ajustar.' : 'Elige el repositorio: una app existente o uno vacío que creaste en GitHub (con README y develop).');
      }
      const ahora = reloj.ahora();
      const peticion: Peticion = {
        id: `p-${nuevoId()}`, texto, modo: pedido.modo, archivos: pedido.archivos ?? [], ...(pedido.zip ? { zip: pedido.zip } : {}), ...(repo ? { repo } : {}), carrilId, areaDestinoId: AREA_CARRIL[carrilId],
        estado: 'recibida', fecha: ahora, carrilElegido: !!pedido.carrilId, revisar: pedido.revisar,
      };
      const corrida: Corrida = {
        id: siguienteIdCorrida(almacen.leerCorridas(CERRADAS)), carrilId, peticionId: peticion.id, ...(repo ? { repo } : {}),
        pasoActual: 0, intentosPaso: 0, estado: 'en_cola', tokens: 0, inicio: ahora,
      };
      guardarCorrida(corrida, { peticiones: [peticion] }, 'peticion.recibida');
      hito('gerencia', `Petición recibida: «${corto(texto)}». Corrida ${num(corrida)} en cola para el brief de Juan.`);
      bombear();
      // Lo último guardado: si ya arrancó, la oficina no debe ver un estado anterior al del WebSocket.
      return { peticion: almacen.leerPeticion(peticion.id) ?? peticion, corrida: almacen.leerCorridas(CERRADAS).find((x) => x.id === corrida.id) ?? corrida };
    },

    /** Johan responde las preguntas de Juan, sigue con los supuestos o envía el brief que revisó. */
    accionBrief(peticionId: string, accion: CuerpoAccionBrief) {
      const { p, c } = briefPendiente(peticionId, accion.accion === 'enviar' ? 'en_revision' : 'esperando_respuestas');
      const brief = p.brief!;
      const cambios: Partial<Brief> = accion.accion === 'responder'
        ? { respuestas: accion.respuestas, version: brief.version + 1 }
        : accion.accion === 'enviar'
          ? { prompt: accion.prompt, version: brief.version + (accion.prompt !== brief.prompt ? 1 : 0) }
          : {};
      // Johan ajustó la ruta: los pasos opcionales que dejó marcados, con las mismas reglas que Juan.
      const carril = carriles.find((x) => x.id === brief.carrilId);
      if (accion.opcionales && carril) {
        const { ruta, avisos } = rutaElegida(carril, brief.ruta, accion.opcionales);
        if (JSON.stringify(ruta) !== JSON.stringify(brief.ruta)) {
          cambios.ruta = ruta;
          cambios.avisosRuta = avisos.length ? avisos : undefined;
          cambios.version = (cambios.version ?? brief.version) === brief.version ? brief.version + 1 : cambios.version;
        }
      }
      enviarBrief(p, c, cambios);
      // La tarjeta de la bandeja queda resuelta con la opción equivalente.
      const d = almacen.leerDecisiones().find((x) => x.estado === 'pendiente' && x.tipo === 'preguntas_brief' && x.corridaId === c.id);
      if (d) {
        const eleccion = accion.accion === 'supuestos' ? 'supuestos' : 'responder';
        const opcion = d.opciones.find((o) => o.id === eleccion);
        const resultado = accion.accion === 'responder' ? 'Preguntas respondidas: el brief sale hacia el área.'
          : accion.accion === 'enviar' ? 'Brief revisado por Johan: sale hacia el área.' : 'El brief sale con los supuestos de Juan.';
        const ahora = reloj.ahora();
        almacen.guardar({ decisiones: [{ ...d, estado: 'resuelta', eleccion, resueltaEn: ahora, resultado }] });
        publicador.publicar({ tipo: 'decision.resuelta', id: d.id, estado: 'resuelta', eleccion, accion: opcion?.accion ?? 'responder_brief', resultado, resueltaEn: ahora });
      }
      publicarMetricas();
      bombear();
      return almacen.leerPeticion(peticionId)!;
    },

    /** Acciones de la bandeja que mueven corridas (el despachador resuelve la tarjeta). */
    acciones: {
      /** "Aprobar corrección" en la tarjeta de un hallazgo: arranca su Corrección. */
      abrir_correccion: (d: Decision): Efecto => {
        const { corrida } = corregirHallazgo(hallazgoPendiente(d.hallazgoId));
        return { estado: 'resuelta', resultado: `Johan aprobó la corrección: corrida ${num(corrida)}.` };
      },
      /** "Descartar" en la tarjeta de un hallazgo, con el motivo opcional. */
      descartar_hallazgo: (d: Decision, motivo?: string): Efecto => {
        descartarHallazgo(hallazgoPendiente(d.hallazgoId), motivo);
        return { estado: 'resuelta', resultado: `Johan descartó el hallazgo.${motivo ? ` Motivo: ${motivo}` : ''}` };
      },

      /**
       * En "Revisar PR": fusiona el PR con el token de los agentes, solo con el CI en verde. En una
       * corrida detenida: la reintenta desde el mismo paso, con intentos, vueltas y tope de nuevo.
       */
      aprobar_paso: async (d: Decision) => {
        if (d.tipo === 'reintentos_agotados') {
          const c = corridaDe(d);
          if (!c || c.estado !== 'esperando_aprobacion') throw new ErrorCarriles('La corrida de esta tarjeta ya no espera una decisión.', 409);
          guardarCorrida({ ...c, estado: 'en_cola', intentosPaso: 0, vueltas: 0, diagnosticos: undefined, error: undefined, tokensAprobados: c.tokens }, {}, 'corrida.reintentada');
          hito('gerencia', `Johan pidió reintentar la corrida ${num(c)}.`);
          queueMicrotask(bombear);
          return { estado: 'resuelta' as const, resultado: 'La corrida reintenta el paso.' };
        }
        if (d.tipo === 'aprobar_spec') {
          const c = corridaDe(d);
          if (!c || c.estado !== 'esperando_aprobacion') throw new ErrorCarriles('La corrida de esta tarjeta ya no espera tu aprobación.', 409);
          guardarCorrida({ ...c, estado: 'en_cola', pasoActual: c.pasoActual + 1, intentosPaso: 0, cambiosPedidos: undefined }, {}, 'corrida.spec_aprobada');
          if (c.carrilId === 'correccion') {
            hito('auditoria', `Johan aprobó la corrección de la corrida ${num(c)}: Calidad escribe la prueba que reproduce el error.`);
          } else {
            hito('producto', `Johan aprobó la spec de la corrida ${num(c)}: Calidad escribe las pruebas de aceptación.`);
          }
          queueMicrotask(bombear);
          return { estado: 'resuelta' as const, resultado: c.carrilId === 'correccion' ? 'Corrección aprobada: Calidad reproduce el error con una prueba.' : 'Spec aprobada: sigue Calidad con las pruebas.' };
        }
        if (d.tipo !== 'revisar_pr') throw new ErrorCarriles('Esta tarjeta no se aprueba desde la bandeja.', 409);
        const pr = almacen.leerPrs().find((x) => x.url === d.prUrl);
        if (!pr || pr.estado !== 'abierto') throw new ErrorCarriles('El PR ya no está abierto.', 409);
        if (pr.ci !== 'verde') throw new ErrorCarriles(`Espera a que el CI quede en verde para fusionar (ahora está ${pr.ci === 'rojo' ? 'en rojo' : pr.ci === 'pendiente' ? 'en curso' : 'sin CI'}).`, 409);
        if (!deps.prs) throw new ErrorCarriles(SIN_TOKEN_AGENTES, 503);
        await deps.prs.fusionar(pr.repo, pr.numero, pr.sha);
        // El motor recibe el PR fusionado después de que la tarjeta quede resuelta con "Fusionar".
        const ahora = reloj.ahora();
        setTimeout(() => deps.procesarPr?.({ repo: pr.repo, numero: pr.numero, titulo: pr.titulo, url: pr.url, rama: pr.rama, sha: pr.sha ?? '', borrador: !!pr.borrador, estado: 'fusionado', ci: pr.ci, abierto: pr.abierto, fusionado: ahora }), 0);
        return { estado: 'resuelta' as const, resultado: `PR #${pr.numero} fusionado desde la bandeja.` };
      },

      /**
       * "Pedir cambios" en la aprobación de la spec: la corrida vuelve a la spec con la instrucción de
       * Johan, que leen Tiffanni y Carolina al repetir sus pasos.
       */
      pedir_cambios: (d: Decision, instruccion?: string) => {
        const texto = instruccion?.trim();
        if (!texto) throw new ErrorCarriles('Escribe qué hay que cambiar.');
        if (d.tipo !== 'aprobar_spec') throw new ErrorCarriles('Esta tarjeta no admite pedir cambios.', 409);
        const c = corridaDe(d);
        if (!c || c.estado !== 'esperando_aprobacion') throw new ErrorCarriles('La corrida de esta tarjeta ya no espera tu aprobación.', 409);
        const ruta = trabajo.pasoDe(c).ruta;
        const spec = ruta.findIndex((p) => tipoDePaso(p) === 'spec');
        if (spec < 0) throw new ErrorCarriles('La ruta de la corrida no tiene spec.', 409);
        guardarCorrida({ ...c, estado: 'en_cola', pasoActual: spec, intentosPaso: 0, cambiosPedidos: texto }, {}, 'corrida.cambios_pedidos');
        hito(c.carrilId === 'correccion' ? 'auditoria' : 'producto', `Johan pidió cambios ${c.carrilId === 'correccion' ? 'al error documentado' : 'a la spec'} de la corrida ${num(c)}: «${corto(texto)}»`);
        queueMicrotask(bombear);
        return { estado: 'resuelta' as const, resultado: `Cambios pedidos: «${corto(texto)}»` };
      },

      /** Cancela la corrida de la tarjeta: se borra su copia (el PR, si existe, sigue en GitHub). */
      /** Una corrida detenida: Brayan (Calidad) revisa dónde está el error y la manda al área responsable. */
      mandar_a_calidad: (d: Decision) => {
        const c = corridaDe(d);
        if (!c || c.estado !== 'esperando_aprobacion') throw new ErrorCarriles('La corrida de esta tarjeta ya no espera una decisión.', 409);
        guardarCorrida({ ...c, estado: 'en_cola', diagnostico: { motivo: c.error ?? 'La corrida se detuvo.' } }, {}, 'corrida.a_calidad');
        hito('qa', `Johan mandó la corrida ${num(c)} a Calidad: Brayan revisa dónde está el error.`);
        queueMicrotask(bombear);
        return { estado: 'resuelta' as const, resultado: 'Calidad revisa dónde está el error y manda la corrida al responsable.' };
      },

      /** Johan autoriza la excepción que pidió Calidad: el paso trabado sigue con ella, solo en esta corrida. */
      autorizar_excepcion: (d: Decision) => {
        const c = corridaDe(d);
        if (!c || c.estado !== 'esperando_aprobacion') throw new ErrorCarriles('La corrida de esta tarjeta ya no espera una decisión.', 409);
        const pendiente = (c.autorizaciones ?? []).findLastIndex((z) => !z.aprobada);
        if (pendiente < 0) throw new ErrorCarriles('Esta corrida no tiene una autorización pendiente.', 409);
        const z = c.autorizaciones![pendiente]!;
        const carril = carriles.find((x) => x.id === c.carrilId);
        const p = c.peticionId ? almacen.leerPeticion(c.peticionId) : null;
        const indice = carril ? rutaDeCorrida(carril, p?.brief).findIndex((q) => q.id === z.pasoId) : -1;
        const autorizaciones = c.autorizaciones!.map((x, i) => (i === pendiente ? { ...x, aprobada: true } : x));
        guardarCorrida({ ...c, estado: 'en_cola', pasoActual: indice >= 0 ? indice : c.pasoActual, intentosPaso: 0, vueltas: 0, error: undefined, tokensAprobados: c.tokens, autorizaciones }, {}, 'corrida.autorizada');
        hito('gerencia', `Johan autorizó una excepción en la corrida ${num(c)}: ${z.archivos.join(', ')}.`);
        queueMicrotask(bombear);
        return { estado: 'resuelta' as const, resultado: `Autorizada: ${z.archivos.join(', ')}. El paso sigue con esa excepción.` };
      },

      cancelar_corrida: (d: Decision) => {
        const c = corridaDe(d);
        if (c && c.estado !== 'terminada' && c.estado !== 'cancelada' && c.estado !== 'fallida') {
          guardarCorrida({ ...c, estado: 'cancelada', fin: reloj.ahora(), motivoEspera: undefined }, {}, 'corrida.cancelada');
          hito('gerencia', `Johan canceló la corrida ${num(c)}.`);
          // Una Corrección de un hallazgo: el hallazgo vuelve a la bandeja.
          if (c.hallazgoId) cerrarHallazgo(c, false);
          void limpiar(c);
          // Carpeta local: se borra la rama que entregó la corrida, solo si Johan no la fusionó.
          if (copias && c.repo && esRepoLocal(c.repo) && c.ramaLocal) {
            const { rama, sha } = c.ramaLocal;
            void copias.estadoRamaLocal(c.repo, rama, sha)
              .then((estado) => (estado === 'abierta' ? copias.borrarRamaLocal(c.repo!, rama) : undefined))
              .catch((e) => hito('gerencia', `No se pudo borrar la rama ${rama} de tu carpeta: ${e instanceof Error ? e.message : String(e)}`));
          }
          publicarMetricas();
        }
        return { estado: 'resuelta' as const, resultado: 'Corrida cancelada.' };
      },

      seguir_con_supuestos: (d: Decision) => {
        const c = d.corridaId ? almacen.leerCorridas(CERRADAS).find((x) => x.id === d.corridaId) : undefined;
        const p = c?.peticionId ? almacen.leerPeticion(c.peticionId) : null;
        if (c && p?.brief && p.brief.estado === 'esperando_respuestas' && c.estado === 'esperando_aprobacion') {
          enviarBrief(p, c, {});
          queueMicrotask(bombear);
        }
        return { estado: 'resuelta' as const, resultado: 'El brief sale con los supuestos de Juan.' };
      },
    } satisfies Partial<Record<AccionDecision, (d: Decision, instruccion?: string) => Efecto | Promise<Efecto>>>,

    /**
     * Cambiaron PRs (consulta a GitHub, webhook o la fusión desde la bandeja): el CI de la corrida
     * se actualiza; fusionado, la corrida termina y su proyecto se pone al día; cerrado sin
     * fusionar, la corrida queda cancelada y su rama se borra. En los dos casos se borra la copia.
     */
    alCambiarPrs(prs: PullRequest[]) {
      for (const pr of prs) {
        if (!pr.corridaId) continue;
        const c = almacen.leerCorridas(CERRADAS).find((x) => x.id === pr.corridaId);
        if (!c || c.estado === 'terminada' || c.estado === 'cancelada' || c.estado === 'fallida') continue;
        if (c.importacion && !c.importada && pr.numero === c.importacion.prNumero) { alCambiarImportacion(c, pr); continue; }
        if (c.importacion && pr.numero === c.importacion.prNumero) continue;
        const ci = pr.ci === 'verde' || pr.ci === 'rojo' || pr.ci === 'pendiente' ? pr.ci : c.ci;
        const base = { ...c, prUrl: pr.url, prNumero: pr.numero, ci };
        // Abierto (o con cambios pedidos): solo se actualiza el CI y el enlace del PR.
        if (pr.estado !== 'fusionado' && pr.estado !== 'cerrado') {
          if (ci !== c.ci || c.prUrl !== pr.url) guardarCorrida(base);
          continue;
        }
        const fusionado = pr.estado === 'fusionado';
        guardarCorrida({ ...base, estado: fusionado ? 'terminada' : 'cancelada', fin: reloj.ahora(), motivoEspera: undefined }, {}, fusionado ? 'corrida.terminada' : 'corrida.cancelada');
        hito('gerencia', fusionado ? `La corrida ${num(c)} terminó: su PR #${pr.numero} se fusionó.` : `La corrida ${num(c)} se cerró: su PR #${pr.numero} se cerró sin fusionar.`);
        void cerrarCorrida(c, fusionado, pr);
      }
      publicarMetricas();
    },

    /** Al arrancar la fábrica: lo que estaba trabajando vuelve a la cola y se retoma. */
    retomar() {
      const corridas = almacen.leerCorridas(CERRADAS);
      for (const c of retomarCorridas(corridas)) guardarCorrida(c, {}, 'corrida.retomada');
      // Copias que no se pudieron borrar al cerrar (por ejemplo, la vista previa las tenía abiertas).
      for (const c of corridas) {
        if ((c.estado === 'terminada' || c.estado === 'cancelada' || c.estado === 'fallida') && c.carpeta && !c.limpia) void limpiar(c);
      }
      // Adjuntos que ninguna corrida abierta usa: subidos sin pedido o de corridas que cerraron sin copia.
      if (deps.adjuntos) {
        const abiertas = corridas.filter((c) => c.estado !== 'terminada' && c.estado !== 'cancelada' && c.estado !== 'fallida');
        void deps.adjuntos.borrarHuerfanos(abiertas.flatMap(idsDeAdjuntos), EDAD_ADJUNTO_HUERFANO_MS).catch(() => {});
      }
      bombear();
    },

    /** Las carpetas locales registradas, para elegirlas en «Pedirle algo» y verlas en Proyectos. */
    carpetasLocales: () => Object.entries(locales()).map(([repo, ruta]) => ({ repo, ruta })),

    /**
     * Registra una carpeta del PC como repositorio de la fábrica ("local:<nombre>"). Debe ser la raíz de
     * un repositorio Git con develop, fuera de CORRIDAS_DIR. La misma ruta devuelve el mismo registro.
     */
    async agregarCarpetaLocal(ruta: string) {
      if (!copias) throw new ErrorCarriles('Falta CORRIDAS_DIR en el .env: la fábrica no tiene dónde clonar la carpeta.', 503);
      const limpia = ruta.trim().replace(/^"(.*)"$/, '$1').replace(/[\\/]+$/, '');
      if (!limpia) throw new ErrorCarriles('Escribe la ruta de la carpeta.');
      const actuales = locales();
      const ya = Object.entries(actuales).find(([, r]) => r.toLowerCase() === limpia.toLowerCase());
      if (ya) return { repo: ya[0], ruta: ya[1] };
      let nombre: string;
      try {
        nombre = await copias.validarLocal(limpia);
      } catch (e) {
        throw new ErrorCarriles(e instanceof Error ? e.message : String(e));
      }
      let repo = `local:${nombre}`;
      for (let n = 2; actuales[repo]; n++) repo = `local:${nombre}-${n}`;
      almacen.guardar({ ajustes: { [AJUSTE_LOCALES]: { ...actuales, [repo]: limpia } } });
      hito('gerencia', `Carpeta local ${nombreDeRepo(repo)} registrada: ${limpia}.`);
      publicarMetricas();
      return { repo, ruta: limpia };
    },

    /**
     * Cada 5 minutos: si Johan ya fusionó en develop la rama que entregó una corrida de carpeta local,
     * la corrida termina y su carpeta proyecto se pone al día; si la borró sin fusionar, queda cancelada.
     */
    async revisarRamasLocales() {
      if (!copias) return;
      const abiertas = almacen.leerCorridas(CERRADAS)
        .filter((c) => c.repo && esRepoLocal(c.repo) && c.ramaLocal && c.estado !== 'terminada' && c.estado !== 'cancelada' && c.estado !== 'fallida');
      for (const c of abiertas) {
        const estado = await copias.estadoRamaLocal(c.repo!, c.ramaLocal!.rama, c.ramaLocal!.sha).catch(() => 'abierta' as const);
        if (estado === 'abierta') continue;
        const fusionada = estado === 'fusionada';
        guardarCorrida({ ...c, estado: fusionada ? 'terminada' : 'cancelada', fin: reloj.ahora(), motivoEspera: undefined }, {}, fusionada ? 'corrida.terminada' : 'corrida.cancelada');
        cerrarTarjetas(c.id, fusionada ? 'Fusionaste la rama en develop.' : 'Borraste la rama sin fusionarla.');
        hito('gerencia', fusionada
          ? `La corrida ${num(c)} terminó: fusionaste su rama ${c.ramaLocal!.rama} en develop.`
          : `La corrida ${num(c)} se cerró: borraste su rama ${c.ramaLocal!.rama} sin fusionarla.`);
        await cerrarCorrida(c, fusionada);
      }
      if (abiertas.length) publicarMetricas();
    },

    /** Revisa la cola (cada minuto: el plan se renueva, cambia la semana o vuelve el token). */
    bombear,

    /** Los 2 lugares de trabajo, compartidos con la revisión de Auditoría. */
    lugares: {
      reservar(): boolean {
        const enCurso = almacen.leerCorridas(0).filter((c) => c.estado === 'en_curso').length;
        if (enCurso + reservados >= MAX_EN_CURSO) return false;
        reservados++;
        return true;
      },
      liberar() {
        reservados = Math.max(0, reservados - 1);
        bombear();
      },
    },

    /** Un hallazgo de severidad baja (sin tarjeta), desde la pantalla de Auditoría. */
    corregirHallazgo: (id: string) => corregirHallazgo(hallazgoPendiente(id)),
    descartarHallazgo: (id: string, motivo?: string) => descartarHallazgo(hallazgoPendiente(id), motivo),

    /** Llama a Claude registrando el consumo (la revisión de Auditoría usa la misma vigilancia del token). */
    llamar: (l: LlamadaIA) => llamar(l),
    hito,
    ponerOcupado: (id: string, texto: string | null) => ponerOcupado(id, texto, null),

    /** Lo que hace cada persona ahora (la burbuja), para la foto de la oficina. */
    ahora: (): Record<string, string> => Object.fromEntries([...ocupados].map(([id, o]) => [id, o.texto])),

    /** Espera a que termine el trabajo en marcha (pruebas y apagado ordenado). */
    async esperar() {
      while (enMarcha.size) await Promise.allSettled([...enMarcha.values()]);
    },
  };
}

export type Carriles = ReturnType<typeof crearCarriles>;
