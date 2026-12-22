// Reglas de la fábrica que no deben trabar una corrida: lo que el paso de pruebas puede preparar
// en un proyecto que empieza desde cero, y las excepciones que Johan autoriza desde la bandeja.

import type { AutorizacionCorrida } from '@jt/shared';

/** Lo mínimo para correr pruebas, en la raíz: dependencias, bloqueo, fabrica.json y configuración. */
const PREPARACION = /^(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|fabrica\.json|\.gitignore|\.npmrc|tsconfig(\.[\w-]+)?\.json|(vite|vitest)\.config\.(ts|js|mjs|cjs|mts|cts))$/;

/** Un archivo que el paso de pruebas puede crear cuando el proyecto todavía no tiene comando de pruebas. */
export const esArchivoDePreparacion = (ruta: string) => PREPARACION.test(ruta);

/** Secretos y rutas fuera del repositorio: nunca se autorizan. */
const PROHIBIDO = /(^|\/)\.env(\.|$)|\.(pem|key|p12|pfx)$|(^|\/)\.\.(\/|$)|^\/|^[a-z]:/i;

/** Los patrones que se pueden autorizar: sin vacíos, repetidos, secretos ni rutas fuera del repositorio. */
export function patronesAutorizables(patrones: string[]): string[] {
  const limpios = patrones.map((p) => p.trim().replaceAll('\\', '/')).filter((p) => p && !PROHIBIDO.test(p));
  return [...new Set(limpios)].slice(0, 20);
}

/** "src/" vale por la carpeta; "*" por un nivel y "**" por varios; lo demás, el archivo exacto. */
function aRegex(patron: string): RegExp {
  if (patron.endsWith('/')) return new RegExp(`^${escapar(patron)}`);
  const cuerpo = patron.split('**').map((parte) => parte.split('*').map(escapar).join('[^/]*')).join('.*');
  return new RegExp(`^${cuerpo}$`);
}
const escapar = (t: string) => t.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

/** Si un archivo cae dentro de alguno de los patrones autorizados. */
export const permitidoPorExcepcion = (ruta: string, patrones: string[]) => patrones.some((p) => aRegex(p).test(ruta));

/** Los patrones que Johan aprobó para un paso de la corrida. */
export function patronesActivos(c: { autorizaciones?: AutorizacionCorrida[] }, pasoId: string): string[] {
  return (c.autorizaciones ?? []).filter((a) => a.aprobada && a.pasoId === pasoId).flatMap((a) => a.archivos);
}
