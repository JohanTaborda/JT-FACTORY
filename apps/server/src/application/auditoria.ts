// Caso de uso: la revisión semanal de Martín (sección "Auditoría y Sentry", fase 13). Es un trabajo
// propio de Auditoría, aparte de las corridas: por cada repositorio en seguimiento clona develop,
// toma lo que cambió desde la revisión anterior, corre npm audit en Docker y le pide a Martín los
// hallazgos. Ocupa uno de los 2 lugares de trabajo de las corridas mientras revisa.
import type { AreaId, ConfigAuditoria, Decision, Hallazgo, ModeloUso } from '@jt/shared';
import { esquemaAuditoriaIA, nombreDeRepo } from '@jt/shared';
import { decisionDeHallazgo, llevaTarjeta, mensajeAuditoria, resumenAudit, sinRepetidos, tocaRevision, type HallazgoNuevo } from '../domain/auditoria';
import { configProyecto } from '../domain/carriles/proyecto';
import { extraerJson } from '../domain/ia/json';
import type { Almacen } from '../ports/almacen';
import type { PuertoContenedor } from '../ports/contenedor';
import type { PuertoCopias } from '../ports/copias';
import type { LlamadaIA } from '../ports/modelo-ia';
import type { Publicador } from '../ports/publicador';
import type { Reloj } from '../ports/reloj';

/** Cuándo terminó la última revisión completa (todos los repositorios revisados). */
export const AJUSTE_ULTIMA = 'auditoria.ultima';
/** El último commit de develop revisado, por repositorio. */
export const AJUSTE_REVISADO = 'auditoria.revisado';

const LEER = ['Read', 'Grep', 'Glob'];
const MAX_TURNOS = 30;
const LIMITE_AUDIT_MS = 5 * 60_000;
const COMANDO_AUDIT: [string, string][] = [
  ['pnpm-lock.yaml', 'corepack enable && pnpm audit --json'],
  ['package-lock.json', 'npm audit --json'],
];

export interface DepsAuditoria {
  almacen: Almacen;
  publicador: Publicador;
  reloj: Reloj;
  nuevoId: () => string;
  /** null sin CORRIDAS_DIR: no hay dónde clonar. */
  copias: PuertoCopias | null;
  /** null sin Docker: se revisa sin npm audit. */
  contenedor: PuertoContenedor | null;
  config: ConfigAuditoria;
  /** El modelo del uso "auditoria" (data/modelos.json). */
  modelo: ModeloUso;
  /** El prompt de sistema de Martín para la revisión (base de trabajo + su <trabajo> + el paso). */
  sistema: string;
  /** Llama a Claude, registra el consumo y vigila el token; devuelve el texto y los tokens que cuentan. */
  llamar: (l: LlamadaIA) => Promise<{ texto: string; tokens: number }>;
  hito: (areaId: AreaId, texto: string, etiqueta?: 'IMPORTANTE') => void;
  /** Martín trabajando (con lo que hace) o de vuelta en su puesto (null). */
  ponerOcupado: (id: string, texto: string | null) => void;
  /** Los 2 lugares de trabajo que comparte con las corridas. */
  lugares: { reservar(): boolean; liberar(): void };
  /** Los repositorios que sigue la fábrica (y las carpetas locales). */
  repos: () => string[];
  /** El uso del plan llegó al tope de la semana. */
  planEnPausa: () => boolean;
  /** Por qué no se puede llamar a Claude ahora (sin token, token rechazado); null si se puede. */
  iaNoDisponible: () => string | null;
}

export type ResultadoRevision = 'terminada' | 'en_curso' | 'sin_lugar' | 'en_pausa' | 'sin_ia' | 'sin_copias';
/** Lo que responde el botón Revisar ahora: arrancó, o por qué no. */
export type InicioRevision = 'iniciada' | Exclude<ResultadoRevision, 'terminada'>;

export function crearAuditoria(deps: DepsAuditoria) {
  const { almacen, publicador, reloj, nuevoId, config } = deps;
  let enMarcha: Promise<ResultadoRevision> | null = null;

  /** Hallazgos de un repositorio que Martín no debe repetir (el mensaje se los muestra). */
  const reportados = (repo: string) => almacen.leerHallazgos().filter((h) => h.repo === repo && h.estado !== 'corregido');

  /** npm audit (o pnpm audit) en Docker, sin tokens; null si no hay archivo de bloqueo o Docker. */
  async function audit(carpeta: string): Promise<string | null> {
    if (!deps.contenedor || !deps.copias) return null;
    const archivos = await deps.copias.archivosProyecto(carpeta);
    const comando = COMANDO_AUDIT.find(([b]) => archivos.bloqueos.includes(b))?.[1];
    if (!comando) return null;
    const r = await deps.contenedor.ejecutar({ carpeta, imagen: configProyecto(archivos).imagen, comando, limiteMs: LIMITE_AUDIT_MS });
    if (r.codigo === -1 && /No se pudo ejecutar Docker/.test(r.salida)) return null;
    return resumenAudit(r.salida);
  }

  /** Martín revisa y responde con el formato; si no cumple, se le pide una vez más con el error. */
  async function pedirHallazgos(carpeta: string, mensaje: string) {
    const llamada: LlamadaIA = {
      uso: 'auditoria', personajeId: 'martin', modelo: deps.modelo, sistema: deps.sistema, mensaje,
      herramientas: { permitidas: LEER, carpeta, maxTurnos: MAX_TURNOS },
    };
    let r = await deps.llamar(llamada);
    let tokens = r.tokens;
    let v = esquemaAuditoriaIA.safeParse(extraerJson(r.texto));
    if (!v.success) {
      const problema = v.error.issues.slice(0, 3).map((i) => `${i.path.map(String).join('.') || 'respuesta'}: ${i.message}`).join('; ');
      r = await deps.llamar({ ...llamada, mensaje: `${mensaje}\n\nTu respuesta anterior no cumplía el formato (${problema}). Responde solo con el JSON que pide <salida>, sin texto antes ni después.` });
      tokens += r.tokens;
      v = esquemaAuditoriaIA.safeParse(extraerJson(r.texto));
    }
    if (!v.success) throw new Error('Martín no respondió con el formato de la revisión dos veces seguidas.');
    return { ...v.data, tokens };
  }

  /** Guarda los hallazgos nuevos y abre la tarjeta de los de severidad media para arriba. */
  function guardarHallazgos(nuevos: HallazgoNuevo[]): Hallazgo[] {
    const ahora = reloj.ahora();
    const hallazgos: Hallazgo[] = nuevos.map((n) => ({ id: `h-${nuevoId()}`, origen: 'auditoria', ...n, estado: 'nuevo', fecha: ahora }));
    const decisiones: Decision[] = hallazgos.filter((h) => llevaTarjeta(h.severidad)).map((h) => decisionDeHallazgo(h, `d-${nuevoId()}`, ahora));
    if (!hallazgos.length) return [];
    almacen.guardar({ hallazgos, decisiones, eventos: hallazgos.map((h) => ({ tipo: 'hallazgo.nuevo', payload: { id: h.id, repo: h.repo, severidad: h.severidad }, fecha: ahora })) });
    for (const h of hallazgos) publicador.publicar({ tipo: 'hallazgo.nuevo', hallazgo: h });
    for (const d of decisiones) publicador.publicar({ tipo: 'decision.nueva', decision: d });
    return hallazgos;
  }

  /** Revisa un repositorio; devuelve cuántos hallazgos dejó, o lanza un error que se anota. */
  async function revisarRepo(copias: PuertoCopias, repo: string): Promise<number> {
    const nombre = nombreDeRepo(repo);
    const carpeta = copias.carpetaAuditoria(repo, reloj.ahora());
    deps.ponerOcupado('martin', `Revisa los cambios de ${nombre}`);
    try {
      await copias.preparar(repo, carpeta);
      const revisado = almacen.leerAjuste<Record<string, string>>(AJUSTE_REVISADO) ?? {};
      const d = await copias.diffDesde(carpeta, revisado[repo] ?? null, config.ventanaPrimeraDias);
      const avanzar = () => almacen.guardar({ ajustes: { [AJUSTE_REVISADO]: { ...(almacen.leerAjuste<Record<string, string>>(AJUSTE_REVISADO) ?? {}), [repo]: d.cabeza } } });
      if (!d.archivos.length) {
        avanzar();
        deps.hito('auditoria', `Martín revisó ${nombre}: sin cambios en develop desde la revisión anterior.`);
        return 0;
      }
      const mensaje = mensajeAuditoria({ repo, archivos: d.archivos, diff: d.diff, audit: await audit(carpeta).catch(() => null), reportados: reportados(repo) });
      const r = await pedirHallazgos(carpeta, mensaje);
      const nuevos = sinRepetidos(r.hallazgos.map((h) => ({ ...h, repo })), almacen.leerHallazgos());
      const guardados = guardarHallazgos(nuevos);
      const paso = r.tokens > config.maxTokensRepo;
      if (!paso) avanzar();
      deps.hito('auditoria', paso
        ? `Martín revisó ${nombre} y pasó el tope de ${config.maxTokensRepo.toLocaleString('es-CO')} tokens: guardó lo encontrado y la próxima revisión sigue desde el mismo punto.`
        : `Martín revisó ${nombre}: ${guardados.length ? `${guardados.length} ${guardados.length === 1 ? 'hallazgo' : 'hallazgos'}` : 'sin hallazgos'}. ${r.resumen}`);
      return guardados.length;
    } finally {
      deps.ponerOcupado('martin', null);
      await copias.borrar(carpeta).catch(() => undefined);
    }
  }

  async function revisar(copias: PuertoCopias): Promise<ResultadoRevision> {
    const repos = deps.repos();
    deps.hito('auditoria', `Martín empezó la revisión de ${repos.length} ${repos.length === 1 ? 'repositorio' : 'repositorios'}.`);
    let total = 0;
    let fallos = 0;
    for (const repo of repos) {
      try {
        total += await revisarRepo(copias, repo);
      } catch (e) {
        fallos++;
        deps.hito('auditoria', `Martín no pudo revisar ${nombreDeRepo(repo)}: ${e instanceof Error ? e.message : String(e)}. Se reintenta en una hora.`);
      }
    }
    // Completa solo si todos se revisaron: si uno falló, la hora siguiente lo intenta otra vez.
    if (!fallos) almacen.guardar({ ajustes: { [AJUSTE_ULTIMA]: reloj.ahora() } });
    deps.hito('auditoria', `Martín terminó la revisión: ${total} ${total === 1 ? 'hallazgo nuevo' : 'hallazgos nuevos'}${fallos ? `; ${fallos} sin revisar` : ''}.`);
    return 'terminada';
  }

  /** Por qué no se puede revisar ahora (sin contar el lugar de trabajo), o null. */
  function bloqueo(): Exclude<InicioRevision, 'iniciada' | 'sin_lugar'> | null {
    if (enMarcha) return 'en_curso';
    if (!deps.copias) return 'sin_copias';
    if (deps.planEnPausa()) return 'en_pausa';
    if (deps.iaNoDisponible()) return 'sin_ia';
    return null;
  }

  async function revisarAhora(): Promise<ResultadoRevision> {
    const motivo = bloqueo();
    if (motivo || !deps.copias) return motivo ?? 'sin_copias';
    if (!deps.lugares.reservar()) return 'sin_lugar';
    const copias = deps.copias;
    enMarcha = revisar(copias).finally(() => { enMarcha = null; deps.lugares.liberar(); });
    return enMarcha;
  }

  return {
    /** Cada hora: si pasaron los días del intervalo desde la última revisión completa, la arranca. */
    async revisarSiToca() {
      if (!tocaRevision(almacen.leerAjuste<string>(AJUSTE_ULTIMA), reloj.ahora(), config.intervaloDias)) return;
      await revisarAhora();
    },
    /** El botón "Revisar ahora": la arranca si se puede, o dice por qué no. */
    revisarAhora,
    /** El botón: arranca la revisión sin esperarla y responde enseguida. */
    iniciar(): InicioRevision {
      const motivo = bloqueo();
      if (motivo) return motivo;
      const revision = revisarAhora();
      return enMarcha ? (void revision, 'iniciada') : 'sin_lugar';
    },
    enCurso: () => enMarcha !== null,
    /** Espera a que termine la revisión en marcha (pruebas y apagado). */
    async esperar() { await enMarcha; },
  };
}

export type Auditoria = ReturnType<typeof crearAuditoria>;
