// Puerto de respaldos: la copia nocturna de la base en la carpeta de respaldos (DIR_RESPALDOS).
export interface PuertoRespaldos {
  /** Copia consistente de la base con ese nombre; si falla, no queda ningún archivo con ese nombre. */
  crear(nombre: string): Promise<void>;
  /** Nombres de los archivos de la carpeta. */
  listar(): Promise<string[]>;
  borrar(nombre: string): Promise<void>;
}
