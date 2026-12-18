// Puerto del contenedor: los comandos de los agentes (instalar, probar, compilar) corren en Docker,
// con solo la carpeta de la corrida montada y sin ningún token en su entorno.

export interface EjecucionContenedor {
  /** Carpeta de la corrida (se monta en /trabajo). */
  carpeta: string;
  /** Imagen de Docker (por ejemplo, node:24-bookworm). */
  imagen: string;
  comando: string;
  /** Volumen propio de la corrida para node_modules (no se escribe en la carpeta de Windows). */
  volumen?: string;
  /** Tiempo máximo; al pasarlo, el contenedor se detiene. */
  limiteMs: number;
}

export interface ResultadoContenedor {
  codigo: number;
  /** Salida y errores juntos, recortados al final si son muy largos. */
  salida: string;
  /** Se detuvo por tiempo. */
  agotado: boolean;
}

export interface PuertoContenedor {
  ejecutar(e: EjecucionContenedor): Promise<ResultadoContenedor>;
  /** Borra el volumen de una corrida al cerrarla. */
  borrarVolumen(nombre: string): Promise<void>;
}
