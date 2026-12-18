// Carriles de trabajo leídos de data/carriles.json: pasos, quién los hace, aprobaciones y
// topes semanales. La interfaz los usa para mostrar la ruta de cada brief y el paso de cada corrida.

import type { Carril, CarrilId, Corrida, PasoCarril, Peticion, SugerenciasCarril } from '@jt/shared';
import { rutaBaseDe } from '@jt/shared';
import carrilesJson from '@data/carriles.json';
import sugerenciasJson from '@data/sugerencias.json';

export const carriles = carrilesJson as unknown as Carril[];
export const carrilPorId = Object.fromEntries(carriles.map((c) => [c.id, c])) as Record<CarrilId, Carril>;
export const pasoPorId: Record<string, PasoCarril> = Object.fromEntries(carriles.flatMap((c) => c.pasos.map((p) => [p.id, p])));

/** Carriles que Johan puede elegir en "Pedirle algo" (Corrección solo nace de un hallazgo). */
export const CARRILES_PEDIDO: CarrilId[] = ['nueva_funcion', 'ajuste', 'correccion', 'investigar', 'campana'];

// La ruta base, el área de cada carril y la acción de cada paso son reglas compartidas con el servidor.
export { accionDePaso, AREA_CARRIL, esPasoBase as esBase } from '@jt/shared';

export const rutaBase = (carrilId: CarrilId) => rutaBaseDe(carrilPorId[carrilId]);

/** Nombre corto de cada tipo de paso, para las pizarras y la pestaña Corridas. */
const NOMBRE_PASO: Record<string, string> = {
  brief: 'Brief', demanda: 'Validación', spec: 'Spec', diseno: 'Diseño', 'aprob-spec': 'Aprobación de la spec',
  pruebas: 'Pruebas', plan: 'Plan técnico', datos: 'Diseño de datos', backend: 'Backend', frontend: 'Frontend',
  revision: 'Revisión de código', suite: 'Suite completa', seguridad: 'Seguridad', pr: 'PR', fusion: 'Fusión',
  voz: 'Voz del cliente', metrica: 'Métrica de éxito', legal: 'Revisión legal', impl: 'Implementación',
  hallazgo: 'Error documentado', aprob: 'Aprobación', prueba: 'Prueba del error', fix: 'Corrección', informe: 'Informe',
  propuesta: 'Propuesta', costo: 'Revisión de costo',
};

export const nombrePaso = (pasoId: string) => NOMBRE_PASO[pasoId.split('-').slice(1).join('-')] ?? pasoId;

/** Número visible de una corrida: "c-12" → "#12". */
export const numeroCorrida = (id: string) => '#' + id.replace(/^c-/, '');

/** Ruta de una corrida: la del brief de su petición (sin lo quitado) o la ruta base del carril. */
export function rutaDe(corrida: Corrida, peticiones: Peticion[]): PasoCarril[] {
  const ruta = peticiones.find((p) => p.id === corrida.peticionId)?.brief?.ruta;
  if (!ruta) return rutaBase(corrida.carrilId);
  // Igual que el servidor: los pasos en pausa (activo: false) nunca entran en la ruta.
  return ruta.filter((r) => r.origen !== 'quitado').map((r) => pasoPorId[r.pasoId]).filter((p) => p && p.activo !== false);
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
