// Puerto de copias de trabajo: cada corrida trabaja en su propio clon del repositorio, en
// CORRIDAS_DIR (fabrica-corridas\<proyecto>\corrida-<n>-<resumen>), nunca sobre la carpeta de Johan.

export interface PuertoCopias {
  /**
   * Clona el repositorio en la carpeta de la corrida y devuelve su ruta. Si la carpeta ya existe (la
   * corrida se retoma), la reutiliza y trae lo último. El token no queda guardado en la copia.
   */
  preparar(repo: string, carpeta: string): Promise<string>;
  /** La carpeta de una corrida: CORRIDAS_DIR\<nombre del repositorio>\corrida-<n>-<resumen>. */
  carpetaDe(repo: string, corridaId: string, resumen: string): string;
}
