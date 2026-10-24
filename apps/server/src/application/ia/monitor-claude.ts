// Lo que se sabe del token de Claude (el del plan): si falta, si una ANTHROPIC_API_KEY lo taparía,
// si Claude lo rechaza y cuándo vence (CLAUDE_TOKEN_FECHA + 1 año). Lo usan las reglas de alerta y
// la insignia del servidor ("Claude sin acceso"). La verificación cuesta una llamada mínima, así que
// al arrancar solo se hace si la última tiene más de 12 horas o el token cambió; queda guardada.
import type { Alertas, ConfigModelos, EstadoServidor } from '@jt/shared';
import { horasEntre } from '@jt/shared';
import { venceTokenClaude, type AccesoClaude } from '../../domain/office/alerts';
import type { Almacen } from '../../ports/almacen';
import { ErrorAccesoIA, type PuertoIA } from '../../ports/modelo-ia';
import type { Publicador } from '../../ports/publicador';
import type { Reloj } from '../../ports/reloj';
import type { EstadoServidorVivo } from '../estado-servidor';
import { crearRegistrarConsumo } from './consumo';

const CLAVE = 'verificacion_claude';
const VIGENCIA_HORAS = 12;

interface Verificacion { fecha: string; estado: 'ok' | 'invalido'; huella: string; motivo?: string }

export interface MonitorClaude {
  /** null sin token: no hay alertas de acceso que revisar. */
  acceso(): AccesoClaude | null;
  servidor(): EstadoServidor;
  /** Si la IA se puede usar ahora; si no, el motivo para mostrarlo. */
  disponible(): { ok: true } | { ok: false; motivo: string };
  /** Al arrancar: verifica solo si hace falta. Devuelve si llamó a Claude. */
  alArrancar(): Promise<boolean>;
  /** "Verificar conexión": siempre llama a Claude (una respuesta mínima). */
  verificar(): Promise<EstadoServidor>;
  /** Una llamada funcionó: el token sirve. */
  marcarOk(): void;
  /** Claude rechazó el token. */
  marcarInvalido(motivo: string): void;
}

export interface DepsMonitorClaude {
  almacen: Almacen;
  publicador: Publicador;
  reloj: Reloj;
  alertas: Alertas;
  /** null sin CLAUDE_CODE_OAUTH_TOKEN. */
  ia: PuertoIA | null;
  modelos: ConfigModelos;
  estado: EstadoServidorVivo;
  /** ANTHROPIC_API_KEY está en el entorno del servidor. */
  apiKey: boolean;
  /** CLAUDE_TOKEN_FECHA (AAAA-MM-DD). */
  tokenFecha?: string;
}

export function crearMonitorClaude(deps: DepsMonitorClaude): MonitorClaude {
  const { almacen, reloj, ia, modelos, estado, apiKey } = deps;
  const registrar = crearRegistrarConsumo(deps);
  const vence = venceTokenClaude(deps.tokenFecha);
  let actual: AccesoClaude['estado'] = 'revisando';

  const guardar = (v: Verificacion) => almacen.guardar({ ajustes: { [CLAVE]: v } });
  const poner = (cambios: Partial<EstadoServidor>) => estado.actualizar({ tokenClaudeVence: vence, ...cambios });

  // Estado inicial: sin IA, con la API key en el entorno o con lo último que se verificó.
  if (apiKey) {
    actual = 'api_key';
    poner({ claude: 'api_key', motivoClaude: 'ANTHROPIC_API_KEY está en el entorno: tendría prioridad sobre el token del plan, así que la IA está desactivada. Quítala y reinicia el servidor.' });
  } else if (!ia) {
    poner({ claude: 'sin_token', motivoClaude: 'Falta CLAUDE_CODE_OAUTH_TOKEN en el .env del servidor.' });
  } else {
    const ultima = almacen.leerAjuste<Verificacion>(CLAVE);
    if (ultima && ultima.huella === ia.huella()) {
      actual = ultima.estado;
      poner({ claude: ultima.estado, motivoClaude: ultima.motivo, claudeVerificado: ultima.fecha });
    } else {
      poner({ claude: 'revisando' });
    }
  }

  const monitor: MonitorClaude = {
    acceso: () => {
      if (apiKey) return { estado: 'api_key', huella: '', vence };
      if (!ia) return null;
      return vence ? { estado: actual, huella: ia.huella(), vence } : { estado: actual, huella: ia.huella() };
    },

    servidor: () => estado.leer(),

    disponible: () => {
      if (apiKey) return { ok: false, motivo: 'La IA está desactivada: ANTHROPIC_API_KEY está en el entorno del servidor y tendría prioridad sobre el token del plan.' };
      if (!ia) return { ok: false, motivo: 'Falta CLAUDE_CODE_OAUTH_TOKEN en el .env del servidor: la IA no está conectada.' };
      return { ok: true };
    },

    async alArrancar() {
      if (apiKey || !ia) return false;
      const ultima = almacen.leerAjuste<Verificacion>(CLAVE);
      if (ultima && ultima.huella === ia.huella() && horasEntre(ultima.fecha, reloj.ahora()) < VIGENCIA_HORAS) return false;
      await monitor.verificar();
      return true;
    },

    async verificar() {
      if (apiKey || !ia) return estado.leer();
      try {
        const r = await ia.responder({
          uso: 'verificacion', modelo: modelos.usos.verificacion,
          sistema: 'Respondes a una verificación de conexión. Responde solo con la palabra: ok', mensaje: 'ok',
        });
        registrar({ uso: 'verificacion' }, r.consumo);
        monitor.marcarOk();
      } catch (e) {
        if (e instanceof ErrorAccesoIA) monitor.marcarInvalido(e.message);
        else poner({ motivoClaude: `No se pudo verificar: ${e instanceof Error ? e.message : String(e)}` });
      }
      return estado.leer();
    },

    marcarOk() {
      if (!ia) return;
      const fecha = reloj.ahora();
      actual = 'ok';
      guardar({ fecha, estado: 'ok', huella: ia.huella() });
      poner({ claude: 'ok', motivoClaude: undefined, claudeVerificado: fecha });
    },

    marcarInvalido(motivo) {
      if (!ia) return;
      const fecha = reloj.ahora();
      actual = 'invalido';
      guardar({ fecha, estado: 'invalido', huella: ia.huella(), motivo });
      poner({ claude: 'invalido', motivoClaude: motivo, claudeVerificado: fecha });
    },
  };
  return monitor;
}
