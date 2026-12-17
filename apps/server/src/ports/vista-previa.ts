// Puerto de la vista previa de la pantalla de Proyectos: arranca un proyecto en Docker con su modo
// de ejemplo (sin tokens ni variables de entorno), lo detiene y dice si ya responde.

export interface ArranqueVista {
  /** Nombre fijo del contenedor: hay una sola vista previa a la vez. */
  nombre: string;
  /** Carpeta del proyecto o de la corrida (se monta en /trabajo). */
  carpeta: string;
  imagen: string;
  /** Instalar y arrancar en modo de ejemplo, en un solo comando. */
  comando: string;
  /** Volumen de node_modules (el de la corrida o uno propio del proyecto). */
  volumen: string;
  /** Puerto del PC, solo en 127.0.0.1; dentro del contenedor es el mismo. */
  puerto: number;
}

export interface PuertoVistaPrevia {
  /** Arranca el contenedor en segundo plano (si ya había uno con ese nombre, lo reemplaza). */
  arrancar(a: ArranqueVista): Promise<void>;
  /** Detiene y borra el contenedor; si no existe, no hace nada. */
  detener(nombre: string): Promise<void>;
  /** Si el contenedor sigue corriendo. */
  corriendo(nombre: string): Promise<boolean>;
  /** Las últimas líneas de su salida. */
  salida(nombre: string): Promise<string>;
  /** Si la app ya responde en ese puerto. */
  responde(puerto: number): Promise<boolean>;
}
