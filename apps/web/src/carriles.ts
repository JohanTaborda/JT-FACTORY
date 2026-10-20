// Carriles de trabajo leídos de data/carriles.json: pasos, quién los hace, aprobaciones y
// topes semanales. La interfaz los usa para mostrar la ruta de cada brief y el paso de cada corrida.

import type { AreaId, Carril, CarrilId, Corrida, PasoCarril, Peticion, SugerenciasCarril } from '@jt/shared';
import carrilesJson from '@data/carriles.json';
import sugerenciasJson from '@data/sugerencias.json';

export const carriles = carrilesJson as unknown as Carril[];
export const carrilPorId = Object.fromEntries(carriles.map((c) => [c.id, c])) as Record<CarrilId, Carril>;
export const pasoPorId: Record<string, PasoCarril> = Object.fromEntries(carriles.flatMap((c) => c.pasos.map((p) => [p.id, p])));

/** Carriles que Johan puede elegir en "Pedirle algo" (Corrección solo nace de un hallazgo). */
export const CARRILES_PEDIDO: CarrilId[] = ['nueva_funcion', 'ajuste', 'investigar', 'campana'];

/** Área que recibe el brief en cada carril. */
export const AREA_CARRIL: Record<CarrilId, AreaId> = {
  nueva_funcion: 'producto', ajuste: 'producto', correccion: 'auditoria', investigar: 'revops', campana: 'revops',
};

/** Un paso es de la ruta base si es obligatorio o si el catálogo solo permite quitarlo. */
export const esBase = (p: PasoCarril) => p.obligatorio || !!p.cuando?.startsWith('Se quita');

export const rutaBase = (carrilId: CarrilId) => carrilPorId[carrilId].pasos.filter(esBase);

/** Qué hace cada tipo de paso (por el final de su id), para mostrar la ruta en palabras. */
const ACCION: Record<string, string> = {
  brief: 'arma el brief', demanda: 'valida la demanda y el contexto', spec: 'escribe la spec', diseno: 'diseña',
  'aprob-spec': 'aprueba la spec', pruebas: 'convierte los criterios en pruebas', plan: 'hace el plan técnico',
  datos: 'diseña los datos', backend: 'implementa el backend', frontend: 'implementa el frontend',
  revision: 'revisa el código', suite: 'corre toda la suite', seguridad: 'revisa la seguridad', pr: 'abre el PR',
  fusion: 'fusiona el PR', voz: 'aporta la voz del cliente', metrica: 'define la métrica de éxito',
  legal: 'hace la revisión legal', impl: 'implementa con la prueba primero', hallazgo: 'documenta el hallazgo',
  aprob: 'aprueba', prueba: 'escribe la prueba que reproduce el error', fix: 'corrige hasta que la prueba pasa',
  informe: 'investiga y entrega un informe', propuesta: 'propone la campaña y sus textos', costo: 'revisa el costo',
};

export const accionDePaso = (pasoId: string) => ACCION[pasoId.split('-').slice(1).join('-')] ?? pasoId;

/** Nombre corto de cada tipo de paso, para las pizarras y la pestaña Corridas. */
const NOMBRE_PASO: Record<string, string> = {
  brief: 'Brief', demanda: 'Validación', spec: 'Spec', diseno: 'Diseño', 'aprob-spec': 'Aprobación de la spec',
  pruebas: 'Pruebas', plan: 'Plan técnico', datos: 'Diseño de datos', backend: 'Backend', frontend: 'Frontend',
  revision: 'Revisión de código', suite: 'Suite completa', seguridad: 'Seguridad', pr: 'PR', fusion: 'Fusión',
  voz: 'Voz del cliente', metrica: 'Métrica de éxito', legal: 'Revisión legal', impl: 'Implementación',
  hallazgo: 'Hallazgo', aprob: 'Aprobación', prueba: 'Prueba del error', fix: 'Corrección', informe: 'Informe',
  propuesta: 'Propuesta', costo: 'Revisión de costo',
};

export const nombrePaso = (pasoId: string) => NOMBRE_PASO[pasoId.split('-').slice(1).join('-')] ?? pasoId;

/** Número visible de una corrida: "c-12" → "#12". */
export const numeroCorrida = (id: string) => '#' + id.replace(/^c-/, '');

/** Ruta de una corrida: la del brief de su petición (sin lo quitado) o la ruta base del carril. */
export function rutaDe(corrida: Corrida, peticiones: Peticion[]): PasoCarril[] {
  const ruta = peticiones.find((p) => p.id === corrida.peticionId)?.brief?.ruta;
  if (!ruta) return rutaBase(corrida.carrilId);
  return ruta.filter((r) => r.origen !== 'quitado').map((r) => pasoPorId[r.pasoId]).filter(Boolean);
}

/** Paso en el que va la corrida. */
export const pasoDe = (corrida: Corrida, peticiones: Peticion[]): PasoCarril | undefined =>
  rutaDe(corrida, peticiones)[corrida.pasoActual];

/** Corridas que siguen abiertas (no terminadas, fallidas ni canceladas). */
export const corridaAbierta = (c: Corrida) => c.estado === 'en_cola' || c.estado === 'en_curso' || c.estado === 'esperando_aprobacion';

const sugerencias = sugerenciasJson as SugerenciasCarril;

/** Minúsculas y sin tildes, para comparar palabras sin importar cómo se escriban. */
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Sugerencia rápida de carril para "Crear algo nuevo", con las palabras de data/sugerencias.json
 * (sin IA): gana la primera regla con alguna palabra en el texto. Juan decide el carril al enviar.
 */
export function sugerirCarril(texto: string): CarrilId {
  const t = normalizar(texto);
  return sugerencias.reglas.find((r) => r.palabras.some((p) => t.includes(normalizar(p))))?.carrilId ?? sugerencias.porDefecto;
}
