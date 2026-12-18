// Puerto de los archivos de una corrida que viven en la fábrica y no en el repositorio: las imágenes
// del diseño de Carolina (data/corridas/<corrida>/diseno/). El adaptador usa el disco.

export interface PuertoArchivosCorrida {
  /** Guarda un archivo del diseño de la corrida. */
  guardar(corridaId: string, archivo: string, datos: Uint8Array): Promise<void>;
  /** Lee un archivo del diseño; null si no existe. */
  leer(corridaId: string, archivo: string): Promise<Uint8Array | null>;
  /**
   * Copia las imágenes del diseño dentro de la copia del repositorio (en .fabrica/diseno, que no
   * entra en los commits) para que Desarrollo las vea; devuelve la carpeta relativa a la copia.
   */
  copiarALaCopia(corridaId: string, carpetaCopia: string): Promise<string>;
  /**
   * Escribe un archivo dentro de la copia (el diseño en docs/diseno/, que sí entra en el commit).
   * `ruta` es relativa a la copia y no puede salir de ella.
   */
  escribirEnLaCopia(carpetaCopia: string, ruta: string, datos: Uint8Array): Promise<void>;
}
