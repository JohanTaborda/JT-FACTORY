// Puerto de copias de trabajo: cada corrida trabaja en su propio clon del repositorio, en
// CORRIDAS_DIR (fabrica-corridas\<proyecto>\corrida-<n>-<resumen>), nunca sobre la carpeta de Johan.
// Además, cada proyecto tiene fabrica-corridas\<proyecto>\proyecto, en develop y al día.

import type { ArchivosProyecto } from '../domain/carriles/proyecto';

/** Lo que revisa Martín en un repositorio. */
export interface DiffAuditoria {
  diff: string;
  archivos: string[];
  /** El commit de develop revisado (completo): la próxima revisión parte de aquí. */
  cabeza: string;
  /** Desde qué commit se revisó (null: desde el primero). */
  desde: string | null;
}

export interface PuertoCopias {
  /**
   * Clona el repositorio en la carpeta de la corrida y devuelve su ruta. Si la carpeta ya existe (la
   * corrida se retoma), la reutiliza y trae lo último. El token no queda guardado en la copia.
   */
  preparar(repo: string, carpeta: string): Promise<string>;
  /** La carpeta de una corrida: CORRIDAS_DIR\<nombre del repositorio>\corrida-<n>-<resumen>. */
  carpetaDe(repo: string, corridaId: string, resumen: string): string;
  /** La carpeta de una revisión de Auditoría: CORRIDAS_DIR\<nombre del repositorio>\auditoria-<aaaammdd>. */
  carpetaAuditoria(repo: string, fecha: string): string;
  /**
   * Lo que cambió en develop desde `base` (el último commit que revisó Martín), recortado como
   * diff(). Si no hay base o su commit ya no existe, desde el último commit anterior a
   * `ventanaDias` (null si todo el repositorio es más nuevo: desde el primer commit).
   */
  diffDesde(carpeta: string, base: string | null, ventanaDias: number): Promise<DiffAuditoria>;
  /** Pone la copia en la rama de la corrida (la crea desde origin/develop si no existe). */
  rama(carpeta: string, rama: string): Promise<void>;
  /** Guarda todo lo cambiado en un commit; devuelve su hash corto, o null si no había cambios. */
  guardar(carpeta: string, mensaje: string, archivos?: string[]): Promise<string | null>;
  /** Deshace lo que no está en un commit (archivos cambiados y nuevos; no toca lo ignorado). */
  descartar(carpeta: string): Promise<void>;
  /** Archivos cambiados desde un commit (incluye lo que todavía no está en un commit). */
  cambiados(carpeta: string, desde: string): Promise<string[]>;
  /** Hash corto del commit actual. */
  cabeza(carpeta: string): Promise<string>;
  /** Diferencias de la rama frente a origin/develop (recortadas), para la revisión y el PR. */
  diff(carpeta: string): Promise<string>;
  /** Sube la rama de la corrida (nunca develop ni main, nunca a la fuerza). */
  subir(carpeta: string, rama: string): Promise<void>;
  /** Carpeta local: deja la rama de la corrida en el repositorio de Johan (nunca develop ni main). */
  entregarLocal(carpeta: string, rama: string): Promise<void>;
  /**
   * Revisa una carpeta del PC antes de registrarla: ruta completa, raíz de un repositorio Git con
   * develop y fuera de CORRIDAS_DIR. Devuelve el nombre propuesto; si no sirve, un error que lo explica.
   */
  validarLocal(ruta: string): Promise<string>;
  /** Si Johan ya fusionó en develop la rama que entregó la corrida, si sigue abierta o si la borró. */
  estadoRamaLocal(repo: string, rama: string, sha: string): Promise<'abierta' | 'fusionada' | 'borrada'>;
  /** Borra la rama de la corrida en el repositorio de Johan ("Descartar"). */
  borrarRamaLocal(repo: string, rama: string): Promise<void>;
  /** Borra la copia de la corrida. */
  borrar(carpeta: string): Promise<void>;
  /** Trae develop a CORRIDAS_DIR\<proyecto>\proyecto; si Johan editó algo ahí, no la toca. */
  actualizarProyecto(repo: string): Promise<'clonado' | 'actualizado' | 'sucio'>;
  /** La carpeta proyecto de un repositorio y su último commit; null si todavía no existe. */
  infoProyecto(repo: string): Promise<{ carpeta: string; commit: { sha: string; mensaje: string; fecha: string } } | null>;
  /** Lo que hace falta para saber cómo instalar y probar el proyecto. */
  archivosProyecto(carpeta: string): Promise<ArchivosProyecto>;
}
