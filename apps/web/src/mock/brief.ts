// Brief de ejemplo de la Etapa A: el de Delta Airlines de la sección "El brief de Juan".
import type { Brief } from '@jt/shared';
import { BRIEF_DELTA_XML } from './briefDelta';

const SUPUESTOS = [
  'El piloto es para un solo grupo de personal, no para toda la aerolínea.',
  'Los turnos se cargan desde un CSV mientras no exista integración.',
  'Inicio de sesión con usuario y contraseña; el inicio de sesión corporativo queda para después.',
  'Interfaz en español e inglés.',
];

const PREGUNTAS = [
  '¿Qué grupo de personal de Delta usaría primero la aplicación?',
  '¿Cuál es el problema principal hoy: ausencias que se conocen tarde, aprobaciones lentas o falta de reportes?',
  '¿Tienen un sistema de turnos del que debamos leer los datos?',
];

/** Ruta del ejemplo de Delta: la base de Nueva función más los pasos que Juan agregó. */
const RUTA_DELTA: Brief['ruta'] = [
  { pasoId: 'nf-brief', origen: 'base' },
  { pasoId: 'nf-demanda', origen: 'base', motivo: 'El enfoque cambia de validar la demanda a investigar el contexto, porque es un pedido de un cliente.' },
  { pasoId: 'nf-spec', origen: 'base' },
  { pasoId: 'nf-diseno', origen: 'base' },
  { pasoId: 'nf-metrica', origen: 'agregado', motivo: 'Hay que medir si bajan los turnos sin cubrir.' },
  { pasoId: 'nf-legal', origen: 'agregado', motivo: 'Las incapacidades son datos de salud.' },
  { pasoId: 'nf-aprob-spec', origen: 'base' },
  { pasoId: 'nf-pruebas', origen: 'base' },
  { pasoId: 'nf-plan', origen: 'base' },
  { pasoId: 'nf-datos', origen: 'agregado', motivo: 'Es una aplicación nueva con datos de ausencias y turnos.' },
  { pasoId: 'nf-backend', origen: 'base' },
  { pasoId: 'nf-frontend', origen: 'base' },
  { pasoId: 'nf-revision', origen: 'base' },
  { pasoId: 'nf-suite', origen: 'base' },
  { pasoId: 'nf-seguridad', origen: 'base' },
  { pasoId: 'nf-pr', origen: 'base' },
  { pasoId: 'nf-fusion', origen: 'base' },
];

/**
 * Brief de ejemplo: siempre el de Delta Airlines tal como está en el documento (carril Nueva
 * función, área Producto y Diseño y su ruta), sin importar el carril elegido. Solo sirve para
 * ver cómo se ve el panel; en la fase 11 lo reemplaza el brief real de Juan.
 * Con "Revisar brief antes de enviar" queda en revisión para poder editarlo.
 */
export function armarBriefEjemplo(revisar: boolean): Brief {
  return {
    carrilId: 'nueva_funcion', areaId: 'producto',
    motivo: 'Es una aplicación nueva, así que va por Nueva función y empieza en Producto y Diseño.',
    prompt: BRIEF_DELTA_XML, ruta: RUTA_DELTA, supuestos: SUPUESTOS, preguntas: PREGUNTAS,
    estado: revisar ? 'en_revision' : 'esperando_respuestas', version: 1,
  };
}

/** Repositorios de ejemplo para el selector (en la Etapa B salen de GET /api/repos). */
export const reposMock = [
  'jtaborda/portal-clientes',
  'jtaborda/app-reservas',
  'jtaborda/landing-jt-factory',
  'jtaborda/api-pagos',
  'jtaborda/panel-reportes',
];
