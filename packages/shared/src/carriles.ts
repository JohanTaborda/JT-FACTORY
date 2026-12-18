// Reglas de los carriles que comparten el servidor y la interfaz (sección "Carriles y agentes"):
// qué pasos forman la ruta base y qué área recibe el brief. Los carriles salen de data/carriles.json.
import type { AreaId, Carril, CarrilId, PasoCarril } from './modelo';

/** Un paso es de la ruta base si es obligatorio o si el catálogo solo permite quitarlo. */
export const esPasoBase = (p: PasoCarril) => p.activo !== false && (p.obligatorio || !!p.cuando?.startsWith('Se quita'));

/** Carril que se puede pedir (los que están en pausa no corren). */
export const carrilActivo = (c: Pick<Carril, 'activo'>) => c.activo !== false;

/** La ruta base de un carril: lo mínimo que siempre pasa. */
export const rutaBaseDe = (carril: Carril) => carril.pasos.filter(esPasoBase);

/** Área que recibe el brief en cada carril. */
export const AREA_CARRIL: Record<CarrilId, AreaId> = {
  nueva_funcion: 'producto', ajuste: 'producto', correccion: 'auditoria', investigar: 'revops', campana: 'revops',
};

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

/** Un repositorio de una carpeta del PC de Johan (parte 5c de la fase 11): "local:<nombre>". */
export const esRepoLocal = (repo?: string | null): boolean => !!repo?.startsWith('local:');

/** El nombre corto: "tienda" para "JohanTaborda/tienda" y "mi-app" para "local:mi-app". */
export const nombreDeRepo = (repo: string) => (esRepoLocal(repo) ? repo.slice('local:'.length) : repo.split('/')[1] ?? repo);

/** Cómo se muestra un repositorio: "JohanTaborda/tienda" o "mi-app (carpeta local)". */
export const etiquetaRepo = (repo: string) => (esRepoLocal(repo) ? `${nombreDeRepo(repo)} (carpeta local)` : repo);

/** Número de una corrida a partir de su id ("c-12" → 12). */
export const numeroDeCorrida = (id: string) => Number(id.replace(/^c-/, '')) || 0;
