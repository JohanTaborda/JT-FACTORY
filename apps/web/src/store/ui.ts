// Estado de la interfaz: selección, foco de la cámara, chat y modo Contemplar.
import { create } from 'zustand';
import type { AreaId } from '@jt/shared';

export type Foco =
  | { tipo: 'general' }
  | { tipo: 'area'; areaId: AreaId }
  | { tipo: 'personaje'; id: string }
  | { tipo: 'sala' };

export type Pestana = 'perfil' | 'equipo' | 'corridas' | 'historial' | 'envivo';

/** Contadores de la barra superior; un clic abre su detalle. */
export type Contador = 'fecha' | 'curso' | 'prs' | 'entregado' | 'errores' | 'hallazgos' | 'uso' | 'esperan';

/** La propuesta que Johan pasa a la oficina: su tarjeta, el botón (item:<id>:peticion o crear_peticion) y su texto. */
export interface PropuestaAPedir {
  decisionId: string;
  opcionId: string;
  texto: string;
  /** Quién la propuso, para la nota de Pedirle algo. */
  autor?: string;
}

interface UiState {
  personajeId: string | null;
  areaId: AreaId | null;
  pestana: Pestana;
  chatAbierto: boolean;
  contemplar: boolean;
  foco: Foco;
  /** Cambia en cada pedido de foco para que la cámara reaccione aunque el foco sea el mismo. */
  focoVersion: number;
  /** Coordinadores con una respuesta en curso: muestran la burbuja "escribiendo". */
  escribiendo: Record<string, boolean>;
  /** Coordinadores que preparan una opinión formal (llega entera, como tarjeta). */
  opinando: Record<string, boolean>;
  /** Aviso del chat de cada personaje (por ejemplo, si la IA no está disponible). */
  avisoChat: Record<string, string | null>;
  hoverId: string | null;
  /** Menú para convocar coordinadores a la sala de juntas. */
  menuJunta: boolean;
  /** Pizarra o pantalla de un área abierta para leerla (índice en muebles.tableros). */
  tablero: number | null;
  /** Petición cuyo brief de Juan está abierto. */
  briefAbierto: string | null;
  /** "Pedir a la oficina" desde una propuesta: Pedirle algo se llena con su texto y, al enviar, la cierra. */
  propuestaAPedir: PropuestaAPedir | null;
  /** Corrida cuyos documentos (spec, diseño y plan) están abiertos. */
  documentoAbierto: string | null;
  /** Contador de la barra superior con su detalle abierto. */
  detalle: Contador | null;
  /** Chat (de un personaje o de la junta) abierto en el panel grande. */
  chatExpandido: boolean;
  /** Junta del historial abierta con su detalle. */
  juntaAbierta: string | null;
  /** Conversación abierta en solo lectura (el origen de una propuesta). */
  conversacionAbierta: string | null;

  /** Interruptor "Aclaraciones" del panel de la junta (encendido por defecto). */
  aclaracionesJunta: boolean;
  /** Las áreas revisan si hay algo crítico que aclarar (ronda de aclaraciones). */
  revisandoJunta: boolean;

  seleccionarArea: (areaId: AreaId, coordinadorId: string | null) => void;
  seleccionarPersonaje: (id: string) => void;
  enfocar: (foco: Foco) => void;
  cerrar: () => void;
  setPestana: (p: Pestana) => void;
  setChat: (abierto: boolean) => void;
  setContemplar: (v: boolean) => void;
  setEscribiendo: (id: string, v: boolean) => void;
  setOpinando: (id: string, v: boolean) => void;
  setAvisoChat: (id: string, aviso: string | null) => void;
  setHover: (id: string | null) => void;
  setMenuJunta: (abierto: boolean) => void;
  abrirTablero: (i: number | null) => void;
  abrirBrief: (peticionId: string | null) => void;
  pedirDesdePropuesta: (p: PropuestaAPedir | null) => void;
  abrirDocumento: (corridaId: string | null) => void;
  abrirDetalle: (c: Contador | null) => void;
  setChatExpandido: (v: boolean) => void;
  abrirJunta: (id: string | null) => void;
  abrirConversacion: (id: string | null) => void;

  setAclaracionesJunta: (v: boolean) => void;
  setRevisandoJunta: (v: boolean) => void;
  /** Se borraron los datos del servidor: cierra la selección, el chat y los diálogos que los mostraban. */
  olvidarServidor: () => void;
}

export const useUi = create<UiState>()((set) => ({
  personajeId: null,
  areaId: null,
  pestana: 'perfil',
  chatAbierto: false,
  contemplar: false,
  foco: { tipo: 'general' },
  focoVersion: 0,
  escribiendo: {},
  opinando: {},
  avisoChat: {},
  hoverId: null,
  menuJunta: false,
  tablero: null,
  briefAbierto: null,
  propuestaAPedir: null,
  documentoAbierto: null,
  detalle: null,
  chatExpandido: false,
  juntaAbierta: null,
  conversacionAbierta: null,
  aclaracionesJunta: true,
  revisandoJunta: false,

  seleccionarArea: (areaId, coordinadorId) => set((s) => ({
    areaId, personajeId: coordinadorId, pestana: 'perfil', chatAbierto: false, chatExpandido: false,
    foco: { tipo: 'area', areaId }, focoVersion: s.focoVersion + 1,
  })),
  seleccionarPersonaje: (id) => set((s) => ({
    personajeId: id, areaId: null, pestana: 'perfil', chatAbierto: false, chatExpandido: false,
    foco: { tipo: 'personaje', id }, focoVersion: s.focoVersion + 1,
  })),
  enfocar: (foco) => set((s) => ({ foco, focoVersion: s.focoVersion + 1 })),
  cerrar: () => set((s) => ({
    personajeId: null, areaId: null, chatAbierto: false, chatExpandido: false, tablero: null,
    foco: { tipo: 'general' }, focoVersion: s.focoVersion + 1,
  })),
  setPestana: (pestana) => set({ pestana }),
  setChat: (chatAbierto) => set(chatAbierto ? { chatAbierto } : { chatAbierto, chatExpandido: false }),
  setContemplar: (contemplar) => set((s) => ({
    contemplar, chatAbierto: false,
    ...(contemplar ? {} : { foco: { tipo: 'general' as const }, focoVersion: s.focoVersion + 1 }),
  })),
  setEscribiendo: (id, v) => set((s) => ({ escribiendo: { ...s.escribiendo, [id]: v } })),
  setOpinando: (id, v) => set((s) => ({ opinando: { ...s.opinando, [id]: v } })),
  setAvisoChat: (id, aviso) => set((s) => ({ avisoChat: { ...s.avisoChat, [id]: aviso } })),
  setHover: (hoverId) => set({ hoverId }),
  setMenuJunta: (menuJunta) => set({ menuJunta }),
  abrirTablero: (tablero) => set({ tablero }),
  abrirBrief: (briefAbierto) => set({ briefAbierto }),
  pedirDesdePropuesta: (propuestaAPedir) => set({ propuestaAPedir }),
  abrirDocumento: (documentoAbierto) => set({ documentoAbierto }),
  abrirDetalle: (detalle) => set({ detalle }),
  setChatExpandido: (chatExpandido) => set({ chatExpandido }),
  abrirJunta: (juntaAbierta) => set({ juntaAbierta }),
  abrirConversacion: (conversacionAbierta) => set({ conversacionAbierta }),

  setAclaracionesJunta: (aclaracionesJunta) => set({ aclaracionesJunta }),
  setRevisandoJunta: (revisandoJunta) => set({ revisandoJunta }),
  olvidarServidor: () => set((s) => ({
    personajeId: null, areaId: null, chatAbierto: false, chatExpandido: false, tablero: null, hoverId: null,
    menuJunta: false, briefAbierto: null, propuestaAPedir: null, documentoAbierto: null, detalle: null, juntaAbierta: null, conversacionAbierta: null,
    escribiendo: {}, opinando: {}, avisoChat: {}, revisandoJunta: false,
    foco: { tipo: 'general' }, focoVersion: s.focoVersion + 1,
  })),
}));
