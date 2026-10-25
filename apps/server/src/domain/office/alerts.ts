// Reglas de alerta sobre datos reales (sección "Reglas de alerta"): sin azar ni eventos
// inventados. Los umbrales vienen de data/alertas.json.
import type { Alertas, Corrida, Decision, FuentesPendientes, Metricas, Nivel, Niveles, PullRequest } from '@jt/shared';
import { horasEntre } from '@jt/shared';
import type { DatosAlerta } from '../decisions';
import { porRevisar } from './metrics';

/** Un PR que lleva más de `prMaxDias` esperando: Juan lo sube en la bandeja. */
export const prioridadRevisarPr = (pr: PullRequest, ahora: string, a: Alertas): Decision['prioridad'] =>
  horasEntre(pr.abierto, ahora) > a.prMaxDias * 24 ? 'alta' : 'media';

export interface DatosNiveles {
  metricas: Metricas;
  prs: PullRequest[];
  decisiones: Decision[];
  corridas: Corrida[];
}

/**
 * Color de cada contador (tabla de "Interfaz de usuario"). Un contador sin fuente conectada nunca
 * se colorea: muestra "—".
 */
export function calcularNiveles({ metricas: m, prs, decisiones, corridas }: DatosNiveles, ahora: string, a: Alertas, pendientes: FuentesPendientes): Niveles {
  const rojoSi = (condicion: boolean): Nivel => (condicion ? 'rojo' : null);
  const colaHoras = Math.max(0, ...corridas.filter((c) => c.estado === 'en_cola').map((c) => horasEntre(c.inicio, ahora)));
  const pendientesJohan = decisiones.filter((d) => d.estado === 'pendiente');
  const esperaUrgente = pendientesJohan.some((d) => d.prioridad === 'urgente' || horasEntre(d.creada, ahora) > a.decisionMaxHoras);
  const niveles: Niveles = {
    fecha: null,                                                                        // nunca
    curso: rojoSi(colaHoras > a.colaMaxHoras),                                          // hay cola por más de un día
    prs: rojoSi(porRevisar(prs).some((p) => horasEntre(p.abierto, ahora) > a.prMaxDias * 24)), // alguno lleva más de 2 días
    entregado: null,                                                                    // nunca: es tu ritmo
    errores: rojoSi(m.erroresProduccion > 0),                                           // hay uno sobre el umbral
    hallazgos: rojoSi(m.hallazgosCriticos > 0),                                         // hay alguno crítico
    uso: rojoSi(m.usoPlanSemana > a.usoPlanAviso),                                      // pasa del 80 %
    esperan: esperaUrgente ? 'rojo' : pendientesJohan.length ? 'ambar' : null,          // urgente o con más de 24 h
  };
  for (const id of Object.keys(pendientes) as (keyof Niveles)[]) niveles[id] = null;
  return niveles;
}

// ---------------------------------------------------------------------------------------
// Alertas de la bandeja (tipo "alerta"). Cada regla devuelve la alerta calculada o null; el motor
// la convierte en decisión, la actualiza o la cierra. La condición dice qué la hace distinta: una
// línea por elemento (un PR, un repositorio, un token). Una alerta archivada o atendida vuelve
// solo si aparece una línea que no tenía.
// ---------------------------------------------------------------------------------------

export type AlertaCalculada = DatosAlerta;

export const CLAVES_ALERTA = {
  prsEstancados: 'prs_estancados',
  accesoGithub: 'token_github_acceso',
  accesoClaude: 'token_claude_acceso',
  venceGithub: 'token_github_vence',
  venceClaude: 'token_claude_vence',
  usoPlan: 'uso_plan',
  respaldo: 'respaldo_nocturno',
} as const;

const TOKENS_GITHUB = { texto: 'Tokens de GitHub', url: 'https://github.com/settings/personal-access-tokens' };
const dias = (horas: number) => Math.floor(horas / 24);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** PRs abiertos, sin borrador, que pasan el umbral de días; del más viejo al más nuevo. */
export const prsEstancados = (prs: PullRequest[], ahora: string, a: Alertas) =>
  porRevisar(prs).filter((p) => horasEntre(p.abierto, ahora) > a.prMaxDias * 24).sort((x, y) => x.abierto.localeCompare(y.abierto));

/** Una sola alerta que agrupa los PRs estancados, con el enlace de cada uno. */
export function alertaPrsEstancados(prs: PullRequest[], ahora: string, a: Alertas): AlertaCalculada | null {
  const lista = prsEstancados(prs, ahora, a);
  if (!lista.length) return null;
  const masViejo = lista[0];
  return {
    clave: CLAVES_ALERTA.prsEstancados,
    condicion: lista.map((p) => p.url).sort().join('\n'),
    titulo: `${plural(lista.length, 'PR lleva', 'PRs llevan')} más de ${a.prMaxDias} días esperando`,
    contexto: `El más antiguo es ${masViejo.repo}#${masViejo.numero}, con ${plural(dias(horasEntre(masViejo.abierto, ahora)), 'día', 'días')}.`,
    prioridad: 'alta',
    areaOrigenId: 'devsecops',
    enlaces: lista.map((p) => ({ texto: `${p.repo}#${p.numero} · ${p.titulo} · ${plural(dias(horasEntre(p.abierto, ahora)), 'día', 'días')}`, url: p.url })),
  };
}

/** Lo que el servidor sabe del token de GitHub tras la última consulta. */
export interface AccesoGithub {
  estado: 'ok' | 'invalido' | 'sin_acceso';
  /** Huella del token (HMAC), nunca el token: sirve para saber si cambió. */
  huella: string;
  /** Vencimiento (Bogotá), del encabezado github-authentication-token-expiration. */
  vence?: string;
  /** Repositorios que respondieron 403. */
  sinAcceso?: string[];
}

/** Token inválido (401) o sin acceso (403): alerta urgente inmediata, no un error silencioso. */
export function alertaAccesoGithub(acceso: AccesoGithub): AlertaCalculada | null {
  const base = { clave: CLAVES_ALERTA.accesoGithub, prioridad: 'urgente' as const, areaOrigenId: 'devsecops' as const, enlaces: [TOKENS_GITHUB] };
  if (acceso.estado === 'invalido') {
    return {
      ...base,
      condicion: `invalido:${acceso.huella}`,
      titulo: 'GitHub rechaza el token (401)',
      contexto: 'El servidor no puede leer tus PRs. Revisa GITHUB_TOKEN en el .env del servidor y reinicia el servidor.',
    };
  }
  if (acceso.estado === 'sin_acceso') {
    const repos = [...(acceso.sinAcceso ?? [])].sort();
    return {
      ...base,
      condicion: repos.map((r) => `sin_acceso:${acceso.huella}:${r}`).join('\n'),
      titulo: 'El token de GitHub no tiene acceso (403)',
      contexto: `No puede leer ${repos.join(', ')}. Revisa sus permisos: Pull requests y Actions, de lectura.`,
    };
  }
  return null;
}

const TOKEN = {
  github: { clave: CLAVES_ALERTA.venceGithub, nombre: 'El token de GitHub', cambio: 'Genera uno nuevo en GitHub, reemplázalo en GITHUB_TOKEN (en el .env del servidor) y reinicia el servidor.', area: 'devsecops' },
  claude: { clave: CLAVES_ALERTA.venceClaude, nombre: 'El token del plan de Claude', cambio: 'Genera uno nuevo con claude setup-token, reemplázalo en CLAUDE_CODE_OAUTH_TOKEN (en el .env del servidor) y reinicia el servidor.', area: 'devsecops' },
} as const;

/** Un token que vence en menos de `tokenAvisoDias` días. El de Claude recibe datos en la fase 9. */
export function alertaTokenPorVencer(
  token: keyof typeof TOKEN, { huella, vence }: { huella: string; vence?: string }, ahora: string, a: Alertas,
): AlertaCalculada | null {
  if (!vence) return null;
  const horas = horasEntre(ahora, vence);
  if (horas <= 0 || horas >= a.tokenAvisoDias * 24) return null;
  const t = TOKEN[token];
  const d = dias(horas);
  return {
    clave: t.clave,
    condicion: `${huella}:${vence}`,
    titulo: `${t.nombre} vence ${d === 0 ? 'en menos de un día' : `en ${plural(d, 'día', 'días')}`}`,
    contexto: `Vence el ${vence.slice(0, 10)} a las ${vence.slice(11, 16)}. ${t.cambio}`,
    prioridad: d <= 7 ? 'alta' : 'media',
    areaOrigenId: t.area,
    ...(token === 'github' ? { enlaces: [TOKENS_GITHUB] } : {}),
  };
}

/** Lo que el servidor sabe del token de Claude (el del plan). */
export interface AccesoClaude {
  /**
   * api_key: ANTHROPIC_API_KEY está en el entorno; tendría prioridad, así que la IA no se usa.
   * revisando: todavía no se ha verificado; no se crea ni se cierra su alerta de acceso.
   */
  estado: 'ok' | 'invalido' | 'api_key' | 'revisando';
  /** Huella del token (HMAC), nunca el token. */
  huella: string;
  /** Vencimiento: CLAUDE_TOKEN_FECHA + 1 año (ver venceTokenClaude). */
  vence?: string;
}

/** El token de `claude setup-token` dura un año desde que se generó (CLAUDE_TOKEN_FECHA, AAAA-MM-DD). */
export function venceTokenClaude(fecha: string | undefined): string | undefined {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha.trim())) return undefined;
  const d = new Date(fecha.trim() + 'T00:00Z');
  if (Number.isNaN(d.getTime())) return undefined;
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10) + 'T00:00';
}

/** Token de Claude inválido o una ANTHROPIC_API_KEY en el entorno: alerta urgente inmediata. */
export function alertaAccesoClaude(acceso: AccesoClaude): AlertaCalculada | null {
  const base = { clave: CLAVES_ALERTA.accesoClaude, prioridad: 'urgente' as const, areaOrigenId: 'devsecops' as const };
  if (acceso.estado === 'api_key') {
    return {
      ...base,
      condicion: 'api_key',
      titulo: 'ANTHROPIC_API_KEY está en el entorno: la IA está desactivada',
      contexto: 'Tendría prioridad sobre el token del plan y las llamadas irían a la API. Quítala del entorno del servidor y reinícialo.',
    };
  }
  if (acceso.estado === 'invalido') {
    return {
      ...base,
      condicion: `invalido:${acceso.huella}`,
      titulo: 'Claude rechaza el token del plan',
      contexto: 'Los coordinadores no pueden responder. Genera uno nuevo con claude setup-token, reemplázalo en CLAUDE_CODE_OAUTH_TOKEN y CLAUDE_TOKEN_FECHA (en el .env del servidor) y reinicia el servidor.',
    };
  }
  return null;
}

/**
 * Uso del plan en la semana (fase 9): aviso al pasar del 80 % y pausa de los carriles al 100 %.
 * La condición es la semana y el nivel: el aviso archivado no vuelve en la misma semana, pero la
 * pausa sí llega aunque se haya archivado el aviso.
 */
export function alertaUsoPlan(uso: number, semana: string, a: Alertas): (AlertaCalculada & { pausar: boolean }) | null {
  const pausar = uso >= a.usoPlanPausa;
  if (!pausar && uso <= a.usoPlanAviso) return null;
  return {
    clave: CLAVES_ALERTA.usoPlan,
    condicion: `${semana}:${pausar ? 'pausa' : 'aviso'}`,
    titulo: pausar ? `El plan llegó al ${Math.round(uso)} % del tope semanal: carriles en pausa` : `El plan va en ${Math.round(uso)} % del tope semanal`,
    contexto: pausar
      ? 'Ninguna corrida nueva arranca hasta que el uso baje o empiece la semana siguiente.'
      : `Al ${a.usoPlanPausa} % se pausan los carriles.`,
    prioridad: pausar ? 'urgente' : 'alta',
    areaOrigenId: 'administracion',
    pausar,
  };
}

/** ¿Una alerta vuelve después de archivarla o atenderla? Solo si su condición trae algo nuevo. */
export function vuelveAlerta(anterior: Decision['alerta'], nueva: Pick<AlertaCalculada, 'condicion'>): boolean {
  if (!anterior) return true;
  const vistas = new Set(anterior.condicion.split('\n'));
  return nueva.condicion.split('\n').some((linea) => !vistas.has(linea));
}
