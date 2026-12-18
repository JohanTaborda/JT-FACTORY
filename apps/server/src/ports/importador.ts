// Puerto del importador de ZIP (parte 5c de la fase 11): lee las entradas de un ZIP y escribe en la
// copia de la corrida lo que el plan de importación permite. El adaptador usa fflate y el disco.
import type { EntradaZip, PlanImportacion } from '../domain/carriles/zip';

export interface PuertoImportador {
  /** Las entradas y los enlaces simbólicos del ZIP; lanza un error si no es un ZIP válido. */
  leer(datos: Uint8Array): { entradas: EntradaZip[]; enlaces: string[] };
  /** Escribe en la carpeta los archivos del plan, nunca fuera de ella. */
  extraer(datos: Uint8Array, plan: PlanImportacion, carpeta: string): Promise<void>;
  /** Los nombres de la raíz de la carpeta, sin .git ni .fabrica (para saber si el repositorio está vacío). */
  raiz(carpeta: string): Promise<string[]>;
}
