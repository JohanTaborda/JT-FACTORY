// Caso de uso: el trabajo de los pasos de un carril después del brief (fase 11, parte 2). Cada paso
// lo hace su agente con solo sus herramientas, dentro de la copia del repositorio; los comandos
// corren en Docker. La fábrica (no el agente) hace los commits, revisa que Desarrollo no toque las
// pruebas, corre la suite, sube la rama y abre el PR. Después de cada paso, la corrida sigue, vuelve
// a Desarrollo o se reintenta; al agotar intentos, vueltas o tokens, llega una decisión a Johan.
import type { Carril, Corrida, Decision, PasoCarril, Peticion, RegistroPaso, UsoIA } from '@jt/shared';
import { accionDePaso, esquemaAporteIA, esquemaImplIA, esquemaPrIA, esquemaRevisionIA, esquemaSpecIA, esquemaSuiteIA, numeroDeCorrida } from '@jt/shared';
import { perfilDeTrabajo, sistemaDePaso } from '../../domain/carriles/brief';
import { mensajeDePaso } from '../../domain/carriles/mensajes';
import { agenteDelPaso, nombreRama, rutaDeCorrida, tipoDePaso, transicion, type ResultadoPaso, type TipoPaso } from '../../domain/carriles/pasos';
import { configProyecto, type ConfigProyecto } from '../../domain/carriles/proyecto';
import { extraerJson } from '../../domain/ia/json';
import type { PuertoContenedor, ResultadoContenedor } from '../../ports/contenedor';
import type { PuertoCopias } from '../../ports/copias';
import type { PuertoPrs } from '../../ports/git';
import { ErrorAccesoIA, HERRAMIENTA_EJECUTAR, type LlamadaIA } from '../../ports/modelo-ia';
import type { DepsCarriles } from './carriles';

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
/** Archivos de prueba: *.test.*, *.spec.*, o dentro de __tests__, test/ o tests/. */
export const esArchivoDePrueba = (ruta: string) => /(^|\/)(__tests__|tests?)\/|\.(test|spec)\.[a-z0-9]+$/i.test(ruta);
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

  /** La tarjeta cuando la corrida se detiene (intentos, vueltas o tokens agotados). */
  function detener(c: Corrida, paso: PasoCarril, motivo: string) {
    const d: Decision = {
      id: `d-${nuevoId()}`, tipo: 'reintentos_agotados', areaOrigenId: paso.areaId, corridaId: c.id, prioridad: 'alta', estado: 'pendiente', creada: reloj.ahora(),
      titulo: `La corrida ${num(c)} se detuvo: ${nombre(agenteDelPaso(paso, c))} ${accionDePaso(paso.id)}`,
      contexto: corto(motivo, 300),
      opciones: [{ id: 'reintentar', texto: 'Reintentar', accion: 'aprobar_paso' }, { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' }],
    };
    guardarCorrida({ ...c, estado: 'esperando_aprobacion', error: motivo, motivoEspera: undefined }, { decisiones: [d] }, 'corrida.detenida');
    publicador.publicar({ tipo: 'decision.nueva', decision: d });
    hito(paso.areaId, `La corrida ${num(c)} se detuvo y espera tu decisión: ${corto(motivo, 160)}`, 'IMPORTANTE');
  }

  /** Cierra un paso: guarda la corrida en su siguiente estado y lleva el trabajo al área siguiente. */
  function cerrarPaso(c: Corrida, ruta: PasoCarril[], paso: PasoCarril, r: ResultadoPaso) {
    const siguiente = transicion(c, ruta, r, { reintentosMax: alertas.reintentosMax, maxVueltas: MAX_VUELTAS });
    const quien = agenteDelPaso(paso, c);
    if (siguiente.estado === 'esperando_aprobacion' && tipoDePaso(ruta[siguiente.pasoActual] ?? paso) !== 'fusion') {
      const motivo = r.tipo === 'volver'
        ? `Volvió a Desarrollo ${siguiente.vueltas} veces. Lo último: ${r.motivo}`
        : `${nombre(quien)} no pudo terminar el paso tras ${siguiente.intentosPaso} intentos: ${r.tipo === 'fallo' ? r.error : ''}`;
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
      detener(c, paso, `La corrida pasó su tope de ${tope.toLocaleString('es-CO')} tokens (lleva ${c.tokens.toLocaleString('es-CO')}).`);
      return;
    }
    const tipo = tipoDePaso(paso);
    const agente = agenteDelPaso(paso, c);
    const inicio = reloj.ahora();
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
    async agenteResponde<T>(esquema: Esquema<T>, o: { uso: UsoIA; instrucciones: string; permitidas: string[]; extra?: Record<string, string> }): Promise<T> {
      const per = personajes[this.agente] ?? { nombre: nombre(this.agente), cargo: '', perfil: '' };
      const texto = deps.instruccionesPasos?.[o.instrucciones];
      if (!texto) throw new Error(`Faltan las instrucciones del paso (data/prompts/pasos/${o.instrucciones}.txt).`);
      const conComandos = o.permitidas.includes(HERRAMIENTA_EJECUTAR);
      const llamada: LlamadaIA = {
        uso: o.uso, personajeId: this.agente, modelo: modelos.usos[o.uso],
        sistema: sistemaDePaso({ base: deps.promptTrabajo, nombre: per.nombre, cargo: per.cargo, trabajo: perfilDeTrabajo(per.perfil), instrucciones: texto }),
        mensaje: mensajeDePaso({ peticion: this.p, corrida: this.c, paso: this.paso, nombres, extra: o.extra }),
        herramientas: { permitidas: o.permitidas, carpeta: this.carpeta, maxTurnos: this.paso.maxTurnos ?? 40, ...(conComandos ? { ejecutar: this.ejecutar } : {}) },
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

  const PASOS: Record<TipoPaso, (x: ContextoPaso) => Promise<Hecho>> = {
    brief: async () => fallo('El brief lo arma Juan en su propio paso.'),
    fusion: async () => fallo('La fusión la decide Johan con el PR.'),

    /** Tiffanni escribe la spec leyendo el repositorio; la spec se guarda en la fábrica. */
    async spec(x) {
      const r = await x.agenteResponde(esquemaSpecIA, { uso: 'spec', instrucciones: 'spec', permitidas: LEER });
      return ok(r.resumen, { cambios: { spec: r.spec, especialista: r.especialista } });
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
      const b = await x.agenteResponde(esquemaImplIA, { uso, instrucciones: 'impl-codigo', permitidas, extra: { pruebas_nuevas: (archivosPrueba ?? []).join('\n') } });
      const tocados = await x.copias.cambiados(x.carpeta, commitPrueba);
      const pruebasTocadas = tocados.filter((t) => archivosPrueba?.includes(t));
      if (pruebasTocadas.length) {
        await x.copias.descartar(x.carpeta);
        return fallo(`Cambió las pruebas que escribió primero (${pruebasTocadas.join(', ')}): el paso se rechaza y se deshacen sus cambios.`);
      }
      const r = await x.suite(await x.config());
      if (r.codigo !== 0) return fallo(`La suite no pasa${r.agotado ? ' (se detuvo por tiempo)' : ''}:\n${cola(r.salida)}`);
      const cambiados = await x.copias.cambiados(x.carpeta, await x.copias.cabeza(x.carpeta));
      const sha = await x.copias.guardar(x.carpeta, `${correccion ? 'fix' : 'feat'}: implementar la corrida ${n}\n\n${b.resumen}`);
      if (!sha) return fallo('No cambió ningún archivo: la suite pasa, pero no hay código nuevo.');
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
      return r.verde ? ok(r.resumen) : volver(r.observaciones || r.resumen, r.resumen);
    },

    /** Luisa escribe el título y el resumen; la fábrica sube la rama y abre el PR hacia develop. */
    async pr(x) {
      const prs: PuertoPrs | null = deps.prs ?? null;
      if (!prs) return fallo('Falta GITHUB_TOKEN_AGENTES en el .env: la fábrica no puede abrir el PR.');
      const r = await x.agenteResponde(esquemaPrIA, { uso: 'pr', instrucciones: 'pr', permitidas: LEER, extra: { diff: await x.copias.diff(x.carpeta) } });
      const titulo = tituloDePr(r.titulo, x.c.carrilId === 'correccion');
      const pasos = (x.c.registro ?? []).filter((g) => g.resultado === 'ok')
        .map((g) => `- **${nombre(g.agenteId)}** ${accionDePaso(g.pasoId)}: ${g.resumen}${g.commit ? ` (\`${g.commit}\`)` : ''}`);
      const cuerpo = [
        r.resumen.trim(),
        `## Spec\n\n${x.c.spec?.trim() || '—'}`,
        `## Pasos de la corrida\n\n${pasos.join('\n') || '—'}`,
        `---\nCorrida ${num(x.c)} de JT Factory · Petición: «${corto(x.p.texto, 200)}»`,
      ].join('\n\n');
      await x.copias.subir(x.carpeta, x.c.rama!);
      const pr = await prs.crear({ repo: x.c.repo!, rama: x.c.rama!, base: 'develop', titulo, cuerpo });
      deps.sincronizar?.();
      return ok(`Abrió el PR #${pr.numero}: ${titulo}`, { cambios: { prUrl: pr.url, prNumero: pr.numero, ci: 'pendiente' } });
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
