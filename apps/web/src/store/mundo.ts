// Estado del mundo en el cliente. Lo alimenta una fuente de datos (net/fuente.ts):
// en la Etapa A, los datos de ejemplo y el guion; en la Etapa B, el servidor.
// La escena y los paneles solo leen de aquí.

import { create } from 'zustand';
import type {
  Alertas, Area, ConsumoPlan, Conversacion, Coordinador, Corrida, Costos, Decision, EstadoPersonaje, EstadoServidor, EstadoVistaPrevia, FuentesPendientes, Hallazgo, IssueSentry,
  Junta, LineaActividad, MensajeMundo, Metricas, Niveles, OpinionFormal, Personaje, Peticion, ProyectoLocal, PullRequest, SemanaEntregas,
} from '@jt/shared';
import { ahora } from '@jt/shared';
import { puestos } from '@/plano';
import { numeroCorrida } from '@/carriles';

export type PersonajeMundo = Personaje | Coordinador;

/** Foto completa de la oficina: GET /api/estado más el elenco de data/ (o la foto de ejemplo en Demostración). */
export interface FotoMundo {
  /** Conexiones del servidor (GitHub y Claude), para la insignia. Sin él (Demostración), todo está bien. */
  servidor?: EstadoServidor;
  /** Consumo de la semana frente al tope (Uso del plan). Sin él (Demostración), sale de las métricas. */
  consumo?: ConsumoPlan;
  metricas: Metricas;
  /** Color de cada contador según el servidor. Sin él (Demostración), el navegador aplica las reglas. */
  niveles?: Niveles;
  /** Contadores sin fuente todavía, con la fase en que se conectan: muestran "—". */
  pendientes?: FuentesPendientes;
  alertas: Alertas;
  costos: Costos;
  /** Semanas anteriores para "Ritmo de entregas" (la semana actual sale de los PRs). */
  ritmo: SemanaEntregas[];
  prs: PullRequest[];
  issues: IssueSentry[];
  areas: Area[];
  personajes: PersonajeMundo[];
  /** Lo que hace cada persona ahora en su corrida (la burbuja), por id. */
  ahora: Record<string, string>;
  decisiones: Decision[];
  actividad: LineaActividad[];
  conversaciones: Conversacion[];
  junta?: Junta | null;
  peticiones: Peticion[];
  hallazgos: Hallazgo[];
  corridas: Corrida[];
  /** Repositorios de GitHub para el selector de "Pedirle algo" (dueño/nombre). */
  repos: string[];
}

/** Una línea del registro; `orden` ordena las líneas del mismo minuto. */
export interface RegistroPersonaje { fecha: string; texto: string; orden: number }

type EstadoMensaje = Extract<MensajeMundo, { tipo: 'personaje.estado' }>;
type AhoraMensaje = Extract<MensajeMundo, { tipo: 'personaje.ahora' }>;

interface MundoState {
  cargado: boolean;
  /** Estado de la conexión con el servidor (insignia de la barra superior). */
  conexion: 'en_linea' | 'sin_conexion';
  /** Lo que el servidor sabe de sus conexiones: por ejemplo, si GitHub o Claude rechazan el token. */
  servidor: EstadoServidor;
  /** Consumo de la semana (Uso del plan), con su detalle por uso y por personaje. */
  consumo: ConsumoPlan | null;
  /** Sesión con el servidor: mientras sea "requerida" se muestra el inicio de sesión. */
  sesion: 'revisando' | 'requerida' | 'activa';
  metricas: Metricas;
  niveles: Niveles | null;
  pendientes: FuentesPendientes;
  alertas: Alertas;
  costos: Costos;
  ritmo: SemanaEntregas[];
  prs: PullRequest[];
  issues: IssueSentry[];
  areas: Area[];
  personajes: Record<string, PersonajeMundo>;
  /** Lo que hace cada persona ahora en su corrida ("escribe las pruebas del paso…"), aparte de su estado. */
  ahora: Record<string, string>;
  decisiones: Decision[];
  actividad: LineaActividad[];
  conversaciones: Record<string, Conversacion>;
  /** Junta en curso o la última que terminó (solo hay una a la vez). */
  junta: Junta | null;
  /** Juntas que terminaron en esta sesión, la más reciente primero: refrescan el historial (y son el de la Demostración). */
  juntasTerminadas: Junta[];
  peticiones: Peticion[];
  hallazgos: Hallazgo[];
  corridas: Corrida[];
  repos: string[];
  /** Pantalla de Proyectos de Gerencia: la lista (se pide al abrirla) y la vista previa (llega por WebSocket). */
  proyectos: ProyectoLocal[];
  vista: EstadoVistaPrevia;
  /** Puesto propio de cada personaje: siempre vuelve a él (nadie ocupa el puesto de otro). */
  puestoBase: Record<string, string>;
  /** Estado y "ahora" que llegaron mientras la persona caminaba: se aplican cuando vuelve a su puesto. */
  diferido: Record<string, { estado?: EstadoMensaje; ahora?: AhoraMensaje }>;
  /** Estado de cada participante antes de la junta, para devolverlo al terminar. */
  previoJunta: Record<string, { estado: EstadoPersonaje; corridaId?: string; ahora?: string }>;
  /** Registro con hora de cada personaje (En vivo y panel del personaje). */
  registro: Record<string, RegistroPersonaje[]>;
  /** Opiniones formales recibidas, por coordinador. */
  opiniones: Record<string, { fecha: string; opinion: OpinionFormal }[]>;

  cargarFoto: (foto: FotoMundo) => void;
  setProyectos: (proyectos: ProyectoLocal[], vista?: EstadoVistaPrevia) => void;
  aplicar: (m: MensajeMundo) => void;
  /** Cambia la insignia. "en_linea" cancela el borrado pendiente; en Demostración solo sigue al navegador. */
  setConexion: (c: MundoState['conexion']) => void;
  /** "requerida" (401 o cerrar sesión) borra de inmediato los datos del servidor. */
  setSesion: (s: MundoState['sesion']) => void;
  /**
   * El WebSocket con el servidor se cayó: la insignia cambia de inmediato y, si no reconecta antes de
   * MARGEN_SIN_CONEXION_MS, se borran los datos del servidor para no mostrarlos congelados como si
   * estuvieran vivos. Un microcorte no vacía la oficina.
   */
  perderConexion: () => void;
  /** Borra de la memoria todo lo que vino del servidor: la oficina queda como al abrir la página sin él. */
  olvidarServidor: () => void;
  /**
   * La escena avisa que un personaje en tránsito llegó a su destino: si llevaba trabajo a otra
   * área, ya lo dejó en la bandeja; si volvía, se sienta y sigue con lo que tenga pendiente.
   */
  llegar: (id: string) => void;
  /** Dejó el trabajo en la bandeja: vuelve caminando a su propio puesto. */
  terminarEntrega: (id: string) => void;
  agregarMensaje: (coordinadorId: string, mensaje: Conversacion['mensajes'][number]) => void;
  actualizarUltimoMensaje: (coordinadorId: string, texto: string) => void;
  /** Quita la última burbuja (por ejemplo, la respuesta que no llegó por un error). */
  quitarUltimoMensaje: (coordinadorId: string) => void;
  /** La conversación se cerró en el servidor y quedó como memoria: el chat empieza de nuevo. */
  olvidarConversacion: (coordinadorId: string) => void;
  agregarActividad: (linea: Omit<LineaActividad, 'id' | 'fecha'>) => void;
  agregarOpinion: (coordinadorId: string, opinion: OpinionFormal) => void;
}

const METRICAS_VACIAS: Metricas = {
  fecha: '', corridasEnCurso: 0, corridasEnCola: 0, prsPorRevisar: 0, prMasAntiguoDias: 0, entregadoSemana: 0,
  erroresProduccion: 0, usuariosAfectados24h: 0, hallazgosAbiertos: 0, hallazgosCriticos: 0, usoPlanSemana: 0, esperanAJohan: 0,
};
const ALERTAS_VACIAS: Alertas = {
  colaMaxHoras: 24, prMaxDias: 2, decisionMaxHoras: 24, usoPlanAviso: 80, usoPlanPausa: 100, usoPlanTopeSemanal: 2_000_000, reintentosMax: 3, sentryUmbralUsuarios: 10, tokenAvisoDias: 30, respaldoNochesFallidas: 2,
};

/** Tiempo sin conexión con el servidor que se tolera antes de borrar sus datos de la memoria. */
export const MARGEN_SIN_CONEXION_MS = 10_000;

/** Todo lo que viene del servidor, vacío: así arranca la página y así queda al borrarlo. */
const datosVacios = () => ({
  cargado: false,
  servidor: { github: 'ok' } as EstadoServidor,
  consumo: null,
  metricas: METRICAS_VACIAS,
  niveles: null,
  pendientes: {},
  alertas: ALERTAS_VACIAS,
  costos: { moneda: 'USD', costos: [] } as Costos,
  ritmo: [],
  prs: [],
  issues: [],
  areas: [],
  personajes: {},
  ahora: {},
  decisiones: [],
  actividad: [],
  conversaciones: {},
  junta: null,
  juntasTerminadas: [],
  peticiones: [],
  hallazgos: [],
  corridas: [],
  repos: [],
  proyectos: [] as ProyectoLocal[],
  vista: { estado: 'apagada' } as EstadoVistaPrevia,
  puestoBase: {},
  diferido: {},
  previoJunta: {},
  registro: {},
  opiniones: {},
}) satisfies Partial<MundoState>;

/**
 * El aviso «No hay conexión con el servidor»: sin datos y sin conexión, salvo que haga falta iniciar
 * sesión (entonces se muestra el inicio de sesión). Fuera de la Demostración.
 */
export const avisoSinConexion = (s: Pick<MundoState, 'cargado' | 'sesion' | 'conexion'>) =>
  !s.cargado && s.sesion !== 'requerida' && s.conexion === 'sin_conexion';

let contador = 0;
let secuencia = 0;
const nuevoId = (p: string) => `${p}-${Date.now().toString(36)}-${(contador++).toString(36)}`;

const MAX_ACTIVIDAD = 80;
const MAX_REGISTRO = 30;

const enCamino = (e: EstadoPersonaje) => e === 'en_transito' || e === 'entregando';
const upsert = <T,>(lista: T[], item: T, igual: (x: T) => boolean) => [item, ...lista.filter((x) => !igual(x))];

export const useMundo = create<MundoState>()((set, get) => {
  const anotar = (registro: MundoState['registro'], id: string, texto: string) => ({
    ...registro,
    [id]: [{ fecha: ahora(), texto, orden: ++secuencia }, ...(registro[id] ?? [])].slice(0, MAX_REGISTRO),
  });
  const nombreArea = (id: string) => get().areas.find((a) => a.id === id)?.nombre ?? id;
  const deLaCorrida = (corridaId?: string) => (corridaId ? ` ${numeroCorrida(corridaId)}` : '');

  /** Borrado programado tras perder la conexión; se cancela al reconectar. */
  let borrado: ReturnType<typeof setTimeout> | null = null;
  const cancelarBorrado = () => {
    if (borrado) clearTimeout(borrado);
    borrado = null;
  };

  /** Aplica un cambio de estado de una persona (ya sin diferir). Solo el estado: lo que hace va en "ahora". */
  const aplicarEstado = (m: EstadoMensaje) => {
    const s = get();
    const p = s.personajes[m.id];
    if (!p) return;
    // En junta el puesto queda vacío; al volver se usa el puesto indicado o el propio.
    const puestoId = m.estado === 'en_junta' ? undefined
      : m.puestoId ?? p.puestoId ?? (p.estado === 'en_junta' ? s.puestoBase[m.id] : undefined);
    const areaId = (puestoId && puestos.find((x) => x.id === puestoId)?.areaId) || p.areaId;
    const texto = m.estado === 'en_junta' ? 'Va a la sala de juntas' : p.estado === 'en_junta' ? 'Vuelve de la junta a su puesto' : null;
    const previoJunta = { ...s.previoJunta };
    if (m.estado === 'en_junta' && p.estado !== 'en_junta') {
      previoJunta[m.id] = { estado: enCamino(p.estado) ? 'inactivo' : p.estado, corridaId: p.corridaId, ahora: s.ahora[m.id] };
    }
    set({
      personajes: { ...s.personajes, [m.id]: { ...p, estado: m.estado, puestoId, areaId, destinoAreaId: m.estado === 'en_junta' ? undefined : p.destinoAreaId } },
      previoJunta,
      ...(texto ? { registro: anotar(s.registro, m.id, texto) } : {}),
    });
  };

  /** Aplica lo que hace la persona en su corrida (la burbuja y su línea en En vivo). */
  const aplicarAhora = (m: AhoraMensaje) => {
    const s = get();
    const p = s.personajes[m.id];
    if (!p) return;
    const corridaId = m.corridaId === undefined ? (m.ahora ? p.corridaId : undefined) : m.corridaId ?? undefined;
    const ahoraPor = { ...s.ahora };
    if (m.ahora) ahoraPor[m.id] = m.ahora;
    else delete ahoraPor[m.id];
    // En vivo dice qué hace la persona en su corrida, nunca un estado genérico.
    const texto = m.ahora ?? (s.ahora[m.id] && p.corridaId ? `Terminó su parte de la corrida${deLaCorrida(p.corridaId)}` : null);
    set({
      personajes: { ...s.personajes, [m.id]: { ...p, corridaId } },
      ahora: ahoraPor,
      ...(texto ? { registro: anotar(s.registro, m.id, texto) } : {}),
    });
  };

  return {
    ...datosVacios(),
    conexion: 'sin_conexion',
    sesion: 'revisando',

    cargarFoto: (foto) => {
      cancelarBorrado();
      set({
        cargado: true,
        conexion: 'en_linea',
        servidor: foto.servidor ?? { github: 'ok' },
        consumo: foto.consumo ?? null,
        sesion: 'activa',
        metricas: foto.metricas,
        niveles: foto.niveles ?? null,
        pendientes: foto.pendientes ?? {},
        alertas: foto.alertas,
        costos: foto.costos,
        ritmo: foto.ritmo,
        prs: foto.prs,
        issues: foto.issues,
        areas: foto.areas,
        personajes: Object.fromEntries(foto.personajes.map((p) => [p.id, p])),
        ahora: { ...foto.ahora },
        decisiones: foto.decisiones,
        actividad: [...foto.actividad].sort((a, b) => b.fecha.localeCompare(a.fecha)),
        conversaciones: Object.fromEntries(foto.conversaciones.map((c) => [c.coordinadorId, c])),
        junta: foto.junta ?? null,
        peticiones: foto.peticiones,
        hallazgos: foto.hallazgos,
        corridas: foto.corridas,
        repos: foto.repos,
        puestoBase: Object.fromEntries(foto.personajes.filter((p) => p.puestoId).map((p) => [p.id, p.puestoId!])),
        registro: Object.fromEntries(Object.entries(foto.ahora).map(([id, texto]) => [id, [{ fecha: ahora(), texto, orden: ++secuencia }]])),
      });
    },

    setConexion: (conexion) => {
      if (conexion === 'en_linea') cancelarBorrado();
      set({ conexion });
    },
    setSesion: (sesion) => {
      if (sesion === 'requerida') get().olvidarServidor();
      set({ sesion });
    },

    perderConexion: () => {
      set({ conexion: 'sin_conexion' });
      // Los reintentos y los cortes seguidos no alargan el margen: cuenta desde el primer corte.
      if (borrado || !get().cargado) return;
      borrado = setTimeout(() => { borrado = null; get().olvidarServidor(); }, MARGEN_SIN_CONEXION_MS);
    },

    setProyectos: (proyectos, vista) => set(vista ? { proyectos, vista } : { proyectos }),

    olvidarServidor: () => {
      cancelarBorrado();
      set(datosVacios());
    },

    aplicar: (m) => {
      const s = get();
      switch (m.tipo) {
        case 'metricas.actualizadas':
          set({ metricas: m.metricas, ...(m.niveles ? { niveles: m.niveles } : {}) });
          break;
        case 'personaje.mover': {
          const p = s.personajes[m.id];
          if (!p) return;
          // Lleva trabajo a otra área: su puesto sigue siendo suyo mientras va y vuelve.
          set({
            personajes: { ...s.personajes, [m.id]: { ...p, estado: 'en_transito', destinoAreaId: m.destinoAreaId } },
            registro: anotar(s.registro, m.id, `Lleva la corrida${deLaCorrida(p.corridaId)} a ${nombreArea(m.destinoAreaId)}`),
          });
          break;
        }
        case 'personaje.estado': {
          const p = s.personajes[m.id];
          if (!p) return;
          // Si va caminando con una entrega, el estado nuevo espera a que vuelva a su puesto.
          if (enCamino(p.estado) && m.estado !== 'en_junta') {
            set({ diferido: { ...s.diferido, [m.id]: { ...s.diferido[m.id], estado: m } } });
            return;
          }
          aplicarEstado(m);
          break;
        }
        case 'personaje.ahora': {
          const p = s.personajes[m.id];
          if (!p) return;
          // Mientras lleva una entrega, su burbuja sigue siendo la entrega; lo nuevo espera a que vuelva.
          if (enCamino(p.estado)) {
            set({ diferido: { ...s.diferido, [m.id]: { ...s.diferido[m.id], ahora: m } } });
            return;
          }
          aplicarAhora(m);
          break;
        }
        case 'corrida.actualizada':
          set({ corridas: upsert(s.corridas, m.corrida, (x) => x.id === m.corrida.id) });
          break;
        case 'pr.actualizado':
          set({ prs: upsert(s.prs, m.pr, (x) => x.repo === m.pr.repo && x.numero === m.pr.numero) });
          break;
        case 'prs.retirados': {
          // Su repositorio salió del seguimiento: dejan de contar (las métricas llegan aparte).
          const urls = new Set(m.urls);
          set({ prs: s.prs.filter((p) => !urls.has(p.url)) });
          break;
        }
        case 'issue.actualizado':
          set({ issues: upsert(s.issues, m.issue, (x) => x.id === m.issue.id) });
          break;
        case 'decision.nueva':
          if (s.decisiones.some((d) => d.id === m.decision.id)) return;
          set({ decisiones: [...s.decisiones, m.decision] });
          // La tarjeta de una junta no anota línea propia: su hito ("Junta terminada…") llega aparte.
          if (m.decision.origen?.tipo !== 'junta') {
            s.agregarActividad({ areaId: m.decision.areaOrigenId, texto: `Llegó a la bandeja: ${m.decision.titulo}`, etiqueta: 'DECISIÓN' });
          }
          break;
        case 'decision.actualizada':
          set({ decisiones: s.decisiones.map((d) => (d.id === m.decision.id ? m.decision : d)) });
          break;
        case 'decision.resuelta': {
          const d = s.decisiones.find((x) => x.id === m.id);
          if (!d) return;
          // La elección queda en el Historial; Actividad muestra solo sus resultados (hitos).
          const resuelta: Decision = { ...d, estado: m.estado, resueltaEn: m.resueltaEn };
          if (m.eleccion) resuelta.eleccion = m.eleccion;
          if (m.resultado) resuelta.resultado = m.resultado;
          set({ decisiones: s.decisiones.map((x) => (x.id === m.id ? resuelta : x)) });
          break;
        }
        case 'servidor.estado':
          set({ servidor: m.servidor });
          break;
        case 'consumo.actualizado':
          set({ consumo: m.consumo });
          break;
        case 'junta.actualizada': {
          // El resumen de una junta llega después de terminarla: si ya hay otra en curso, no la reemplaza.
          const otraEnCurso = s.junta && s.junta.id !== m.junta.id && s.junta.estado !== 'terminada';
          set({
            ...(otraEnCurso ? {} : { junta: m.junta }),
            ...(m.junta.estado === 'terminada'
              ? { juntasTerminadas: [m.junta, ...s.juntasTerminadas.filter((j) => j.id !== m.junta.id)] }
              : {}),
          });
          break;
        }
        case 'junta.eliminada':
          set({
            juntasTerminadas: s.juntasTerminadas.filter((j) => j.id !== m.id),
            ...(s.junta?.id === m.id ? { junta: null } : {}),
          });
          break;
        case 'hallazgo.nuevo':
        case 'hallazgo.actualizado':
          set({ hallazgos: upsert(s.hallazgos, m.hallazgo, (x) => x.id === m.hallazgo.id) });
          if (m.tipo === 'hallazgo.nuevo') {
            s.agregarActividad({ areaId: 'auditoria', texto: 'Hallazgo nuevo: ' + m.hallazgo.titulo, etiqueta: m.hallazgo.severidad === 'critica' ? 'CRÍTICO' : 'IMPORTANTE' });
          }
          break;
        case 'peticion.actualizada':
          set({ peticiones: upsert(s.peticiones, m.peticion, (x) => x.id === m.peticion.id) });
          break;
        case 'vista.estado':
          set({ vista: m.vista });
          break;
        case 'notificacion':
          s.agregarActividad({ areaId: m.areaId, texto: m.texto, etiqueta: m.etiqueta, ...(m.repositorios ? { repositorios: m.repositorios } : {}) });
          break;
      }
    },

    llegar: (id) => {
      const s = get();
      const p = s.personajes[id];
      if (!p || p.estado !== 'en_transito' || !p.destinoAreaId) return;
      if (p.destinoAreaId !== p.areaId) {
        // Llegó al punto de entrega del área destino: deja la carpeta en la bandeja.
        set({
          personajes: { ...s.personajes, [id]: { ...p, estado: 'entregando' } },
          registro: anotar(s.registro, id, `Deja la corrida${deLaCorrida(p.corridaId)} en la bandeja de ${nombreArea(p.destinoAreaId)}`),
        });
        return;
      }
      // Volvió a su puesto: sigue con lo que llegó mientras caminaba o queda libre.
      const pendiente = s.diferido[id];
      const diferido = { ...s.diferido };
      delete diferido[id];
      set({
        diferido,
        personajes: { ...s.personajes, [id]: { ...p, destinoAreaId: undefined, estado: 'inactivo', puestoId: s.puestoBase[id] ?? p.puestoId } },
      });
      aplicarEstado(pendiente?.estado ?? { tipo: 'personaje.estado', id, estado: 'inactivo' });
      aplicarAhora(pendiente?.ahora ?? { tipo: 'personaje.ahora', id, ahora: null, corridaId: null });
    },

    terminarEntrega: (id) => {
      const s = get();
      const p = s.personajes[id];
      if (!p || p.estado !== 'entregando') return;
      set({
        personajes: { ...s.personajes, [id]: { ...p, estado: 'en_transito', destinoAreaId: p.areaId } },
        registro: anotar(s.registro, id, `Entregó la corrida${deLaCorrida(p.corridaId)} y vuelve a su puesto`),
      });
    },

    agregarMensaje: (coordinadorId, mensaje) => set((s) => {
      const c = s.conversaciones[coordinadorId] ?? { id: nuevoId('c'), coordinadorId, mensajes: [], resumida: false };
      return { conversaciones: { ...s.conversaciones, [coordinadorId]: { ...c, mensajes: [...c.mensajes, mensaje] } } };
    }),

    actualizarUltimoMensaje: (coordinadorId, texto) => set((s) => {
      const c = s.conversaciones[coordinadorId];
      if (!c?.mensajes.length) return {};
      const mensajes = [...c.mensajes];
      mensajes[mensajes.length - 1] = { ...mensajes[mensajes.length - 1], texto };
      return { conversaciones: { ...s.conversaciones, [coordinadorId]: { ...c, mensajes } } };
    }),

    quitarUltimoMensaje: (coordinadorId) => set((s) => {
      const c = s.conversaciones[coordinadorId];
      if (!c) return {};
      return { conversaciones: { ...s.conversaciones, [coordinadorId]: { ...c, mensajes: c.mensajes.slice(0, -1) } } };
    }),

    olvidarConversacion: (coordinadorId) => set((s) => {
      const { [coordinadorId]: _, ...resto } = s.conversaciones;
      return { conversaciones: resto };
    }),

    agregarOpinion: (coordinadorId, opinion) => set((s) => ({
      opiniones: { ...s.opiniones, [coordinadorId]: [...(s.opiniones[coordinadorId] ?? []), { fecha: ahora(), opinion }] },
    })),

    agregarActividad: (linea) => set((s) => ({
      actividad: [{ ...linea, id: nuevoId('a'), fecha: ahora() }, ...s.actividad].slice(0, MAX_ACTIVIDAD),
    })),
  };
});

/**
 * Decisiones pendientes en el orden de Juan (la misma regla del servidor, domain/decisions.ts):
 * primero las urgentes, después las de un hallazgo crítico, después alta, media y baja. Dentro de
 * cada grupo, la que más lleva esperando.
 */
const PESO: Record<Decision['prioridad'], number> = { urgente: 0, alta: 1, media: 2, baja: 3 };
export function ordenarDecisiones(ds: Decision[], hallazgos: Pick<Hallazgo, 'id' | 'severidad'>[] = []) {
  const criticos = new Set(hallazgos.filter((h) => h.severidad === 'critica').map((h) => h.id));
  const grupo = (d: Decision) => (d.prioridad === 'urgente' ? 0 : d.hallazgoId && criticos.has(d.hallazgoId) ? 1 : 1 + PESO[d.prioridad]);
  return ds.filter((d) => d.estado === 'pendiente').sort((a, b) => grupo(a) - grupo(b) || a.creada.localeCompare(b.creada));
}

/** Historial global: lo que salió de la bandeja (resuelto, archivado o cerrado), lo más reciente primero. */
export const historialDecisiones = (ds: Decision[]) =>
  ds.filter((d) => d.estado !== 'pendiente').sort((a, b) => (b.resueltaEn ?? '').localeCompare(a.resueltaEn ?? ''));

export const esCoordinador = (p: PersonajeMundo | undefined): p is Coordinador => !!p && 'modeloIA' in p;
