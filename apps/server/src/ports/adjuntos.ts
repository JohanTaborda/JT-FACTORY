// Puerto de los adjuntos de las peticiones: los archivos de apoyo que sube Johan (capturas, PDF y
// texto). Se guardan en la fábrica, fuera de Git, y se copian a la copia de cada corrida en
// .fabrica/adjuntos (excluida de los commits). El adaptador usa el disco.
import type { ArchivoAdjunto } from '@jt/shared';

export interface PuertoAdjuntos {
  /** Guarda un archivo subido (ya validado) y devuelve su id. */
  guardar(adjunto: Pick<ArchivoAdjunto, 'nombre' | 'tipo' | 'tamano'>, datos: Uint8Array): Promise<string>;
  /** Los datos de un adjunto guardado (con su id); null si no existe. */
  leer(id: string): Promise<ArchivoAdjunto | null>;
  /** El contenido de un adjunto guardado; null si no existe (por ejemplo, el ZIP de una importación). */
  datos(id: string): Promise<Uint8Array | null>;
  /** Copia los adjuntos a la copia del repositorio, con su nombre; devuelve la carpeta relativa a la copia. */
  copiarALaCopia(adjuntos: ArchivoAdjunto[], carpetaCopia: string): Promise<string>;
  /** Borra estos adjuntos (al limpiar la corrida). */
  borrar(ids: string[]): Promise<void>;
  /** Borra los adjuntos que ninguna corrida abierta usa y que tienen más de cierta edad. */
  borrarHuerfanos(conservar: string[], edadMs: number): Promise<void>;
}
