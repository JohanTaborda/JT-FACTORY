// Tipos de lo que el cliente recibe y muestra: mensajes del mundo (sección "API y eventos en
// tiempo real"), líneas de actividad, el detalle de los contadores de la barra superior y la
// configuración de alertas y costos. En la Etapa A los produce la fuente de ejemplo; en la
// Etapa B, el servidor.

import type { ConsumoPlan } from './ia';
import type { AreaId, CarrilId, Conversacion, Corrida, Decision, EstadoDecision, EstadoPersonaje, EstadoVistaPrevia, Hallazgo, Junta, Metricas, Peticion, AccionDecision } from './modelo';

export type EtiquetaActividad = 'IMPORTANTE' | 'CRÍTICO' | 'MENOR' | 'DECISIÓN';

export interface LineaActividad {
  id: string;
  fecha: string;                  // hora real de Bogotá (AAAA-MM-DDTHH:mm)
  areaId: AreaId;
  texto: string;
  etiqueta?: EtiquetaActividad;
  /** Hito del seguimiento de repositorios: los nombres (dueño/nombre), que se despliegan con un clic. */
  repositorios?: string[];
}

/** Pull request de GitHub, tal como lo muestran los contadores y la tarjeta "Revisar PR". */
export interface PullRequest {
  numero: number;
  titulo: string;
  repo: string;                   // dueño/nombre
  url: string;
  rama: string;
  corridaId?: string;
  estado: 'abierto' | 'cambios' | 'fusionado' | 'cerrado';
  /** GitHub Actions en el último commit: en curso, verde, rojo o el repositorio no tiene Actions. */
  ci: EstadoCi;
  abierto: string;                // fecha en que se abrió
  fusionado?: string;
  cerrado?: string;               // fecha en que se cerró sin fusionar
  borrador?: boolean;             // los borradores no esperan revisión
  sha?: string;                   // último commit: si cambia, la tarjeta archivada vuelve
}

export type EstadoCi = 'pendiente' | 'verde' | 'rojo' | 'sin_ci';

/** Issue de Sentry abierto (contador "Errores en producción"). */
export interface IssueSentry {
  id: string;                     // ej. PORTAL-3F2
  titulo: string;
  repo: string;
  usuarios24h: number;
  eventos24h: number;
  sobreUmbral: boolean;
  estado: 'abierto' | 'ignorado' | 'resuelto';
  hallazgoId?: string;
  visto: string;                  // último evento
}

/** Entregas de una semana para la pantalla "Ritmo de entregas" (sale de GitHub). */
export interface SemanaEntregas {
  inicio: string;                 // lunes de la semana (AAAA-MM-DD)
  fusionados: number;             // PRs fusionados esa semana
  cicloHoras?: number;            // promedio de petición a PR listo (con carriles, fase 11)
}

/** Umbrales de las reglas de alerta (data/alertas.json). */
export interface Alertas {
  colaMaxHoras: number;
  prMaxDias: number;
  /** "Esperan a Johan" pasa de ámbar a rojo si una decisión lleva más de estas horas (o es urgente). */
  decisionMaxHoras: number;
  usoPlanAviso: number;
  usoPlanPausa: number;
  /** Tope semanal de tokens de la fábrica (entrada, salida y escritura de caché). */
  usoPlanTopeSemanal: number;
  reintentosMax: number;
  sentryUmbralUsuarios: number;
  tokenAvisoDias: number;
  /** Noches seguidas sin respaldo de la base antes de avisar en la bandeja. */
  respaldoNochesFallidas: number;
}

/** Costos fijos mensuales que anota Johan (data/costos.json). */
export interface Costos {
  moneda: string;
  costos: { concepto: string; mensual: number; nota?: string }[];
}

/** Mensajes del servidor al cliente (WebSocket). */
export type MensajeMundo =
  | { tipo: 'personaje.mover'; id: string; origenAreaId: AreaId; destinoAreaId: AreaId }
  | { tipo: 'personaje.estado'; id: string; estado: EstadoPersonaje; puestoId?: string }
  /**
   * Lo que hace la persona ahora en su corrida, la burbuja ("escribe las pruebas…"). Va aparte
   * del estado: `ahora` en null significa que no tiene un paso de corrida. `corridaId` en null
   * la suelta de su corrida; sin `corridaId`, conserva la que tenía.
   */
  | { tipo: 'personaje.ahora'; id: string; ahora: string | null; corridaId?: string | null }
  | { tipo: 'corrida.actualizada'; corrida: Corrida }
  | { tipo: 'pr.actualizado'; pr: PullRequest }
  /** PRs abiertos de un repositorio que salió del seguimiento: dejan de contar (los fusionados se quedan). */
  | { tipo: 'prs.retirados'; urls: string[] }
  | { tipo: 'issue.actualizado'; issue: IssueSentry }
  | { tipo: 'decision.nueva'; decision: Decision }
  /** Cambió una decisión pendiente, por ejemplo Juan la subió de prioridad. */
  | { tipo: 'decision.actualizada'; decision: Decision }
  /**
   * La decisión salió de la bandeja: resuelta o archivada por Johan (con la opción y la acción
   * ejecutada) o cerrada porque su condición desapareció por un evento real (sin acción).
   */
  | { tipo: 'decision.resuelta'; id: string; estado: Exclude<EstadoDecision, 'pendiente'>; eleccion?: string; accion?: AccionDecision; resultado?: string; resueltaEn: string }
  | { tipo: 'hallazgo.nuevo'; hallazgo: Hallazgo }
  | { tipo: 'hallazgo.actualizado'; hallazgo: Hallazgo }
  | { tipo: 'metricas.actualizadas'; metricas: Metricas; niveles?: Niveles }
  | { tipo: 'servidor.estado'; servidor: EstadoServidor }
  /** Cambió el consumo del plan (después de cada llamada a Claude). */
  | { tipo: 'consumo.actualizado'; consumo: ConsumoPlan }
  | { tipo: 'notificacion'; texto: string; areaId: AreaId; etiqueta?: EtiquetaActividad; repositorios?: string[] }
  | { tipo: 'junta.actualizada'; junta: Junta }
  | { tipo: 'junta.eliminada'; id: string }
  | { tipo: 'peticion.actualizada'; peticion: Peticion }
  /** Cambió la vista previa de la pantalla de Proyectos (arrancando, lista, error, apagada). */
  | { tipo: 'vista.estado'; vista: EstadoVistaPrevia };

// ---------------------------------------------------------------------------------------
// Contadores de la barra superior
// ---------------------------------------------------------------------------------------

export type ContadorId = 'fecha' | 'curso' | 'prs' | 'entregado' | 'errores' | 'hallazgos' | 'uso' | 'esperan';

/** Rojo: hay que atenderlo. Ámbar: hay algo pendiente, todavía sin urgencia. */
export type Nivel = 'rojo' | 'ambar' | null;
export type Niveles = Record<ContadorId, Nivel>;

/**
 * Contadores cuya fuente todavía no está conectada, con la fase en que se conecta. Muestran "—"
 * en lugar de un valor inventado.
 */
export type FuentesPendientes = Partial<Record<ContadorId, number>>;

/**
 * Estado de las conexiones del servidor (por ahora GitHub), para la insignia de la barra superior.
 * - revisando: todavía no termina la primera consulta.
 * - sin_token: falta GITHUB_TOKEN en el .env.
 * - invalido: GitHub rechaza el token (401).
 * - sin_acceso: el token funciona, pero no puede leer algo que necesita (403).
 */
export interface EstadoServidor {
  github: 'revisando' | 'ok' | 'sin_token' | 'invalido' | 'sin_acceso';
  motivo?: string;
  /** Vencimiento del token de GitHub (Bogotá), según la respuesta de GitHub. */
  tokenGithubVence?: string;
  /**
   * Claude (el token del plan):
   * - revisando: todavía no se ha comprobado.
   * - sin_token: falta CLAUDE_CODE_OAUTH_TOKEN.
   * - invalido: Claude rechaza el token.
   * - api_key: ANTHROPIC_API_KEY está en el entorno; tendría prioridad, así que la IA no se usa.
   */
  claude?: 'revisando' | 'ok' | 'sin_token' | 'invalido' | 'api_key';
  motivoClaude?: string;
  /** Vencimiento del token de Claude: CLAUDE_TOKEN_FECHA + 1 año. */
  tokenClaudeVence?: string;
  /** Última verificación de la conexión con Claude. */
  claudeVerificado?: string;
}

/** Foto completa que devuelve GET /api/estado. Las áreas y los personajes salen de data/. */
export interface FotoServidor {
  servidor: EstadoServidor;
  consumo: ConsumoPlan;
  /** Conversaciones abiertas, por personaje (las cerradas viven como memoria). */
  conversaciones: Conversacion[];
  /** La junta en curso, si hay. */
  junta: Junta | null;
  metricas: Metricas;
  niveles: Niveles;
  pendientes: FuentesPendientes;
  alertas: Alertas;
  costos: Costos;
  ritmo: SemanaEntregas[];
  prs: PullRequest[];
  issues: IssueSentry[];
  /** Las pendientes y las últimas del historial (resueltas, archivadas y cerradas). */
  decisiones: Decision[];
  actividad: LineaActividad[];
  corridas: Corrida[];
  hallazgos: Hallazgo[];
  peticiones: Peticion[];
  repos: string[];
  /** Lo que hace cada persona en su corrida, por id (llega con los carriles, fase 11). */
  ahora: Record<string, string>;
}

// ---------------------------------------------------------------------------------------
// Hora real de Bogotá (UTC−5, sin horario de verano). Las fechas se guardan como
// AAAA-MM-DDTHH:mm en hora de Bogotá, así se comparan como texto.
// ---------------------------------------------------------------------------------------

const BOGOTA_MS = -5 * 3_600_000;

/** Fecha de Bogotá (AAAA-MM-DDTHH:mm) de un instante. */
export const fechaBogota = (ms: number = Date.now()) => new Date(ms + BOGOTA_MS).toISOString().slice(0, 16);

/** Ahora, en Bogotá. */
export const ahora = () => fechaBogota();

/** Instante (ms) de una fecha de Bogotá. */
export const msDe = (fecha: string) => Date.parse(fecha + 'Z') - BOGOTA_MS;

/** Fecha de hace `horas` horas (para los datos de ejemplo). */
export const haceHoras = (horas: number) => fechaBogota(Date.now() - horas * 3_600_000);

/** Hora HH:mm de una fecha. */
export const hora = (fecha: string) => fecha.slice(11, 16);

/** Horas que pasaron desde una fecha. */
export const horasDesde = (fecha: string) => (Date.now() - msDe(fecha)) / 3_600_000;

/** Horas entre dos fechas de Bogotá, sin leer el reloj (sirve en el dominio del servidor). */
export const horasEntre = (desde: string, hasta: string) => (msDe(hasta) - msDe(desde)) / 3_600_000;

/** Lunes de la semana de una fecha, a las 00:00 (AAAA-MM-DDT00:00). */
export function lunesDe(fecha: string): string {
  const d = new Date(fecha.slice(0, 10) + 'T00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10) + 'T00:00';
}

/** "hace 5 min", "hace 3 h" o "hace 2 días". */
export function haceCuanto(fecha: string): string {
  const min = Math.max(0, Math.round((Date.now() - msDe(fecha)) / 60_000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return `hace ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** Opinión formal de un coordinador (sección "Opinión formal"); se valida con Zod en la Etapa B. */
export interface OpinionFormal {
  veredicto: 'buena' | 'dudosa' | 'mala';
  razones: string[];
  riesgos: string[];
  recomendacion: string;
  /** Si Johan agregó un matiz: la respuesta a ese matiz, primero (2 o 3 frases). */
  respuestaAlMatiz?: string;
  /** Los supuestos en los que se apoya, aparte (sin marcas de chat en la opinión). */
  supuestos?: string[];
}

/**
 * Sugerencia rápida de carril en "Crear algo nuevo" (data/sugerencias.json): reglas simples por
 * palabras, sin IA. Se revisan en orden y gana la primera que coincide; si ninguna, `porDefecto`.
 */
export interface SugerenciasCarril {
  reglas: { carrilId: CarrilId; palabras: string[] }[];
  porDefecto: CarrilId;
}
