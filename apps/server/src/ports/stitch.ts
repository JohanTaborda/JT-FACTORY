// Puerto de Stitch (Google): las pantallas del diseño de Carolina. El adaptador habla con el MCP
// oficial de Stitch con la clave del .env (STITCH_API_KEY); las pruebas usan un doble.

/** Un servidor MCP por HTTP que el adaptador de IA conecta al paso (la clave va en los encabezados). */
export interface ServidorMcp {
  url: string;
  encabezados: Record<string, string>;
}

/** Las herramientas de Stitch que Carolina puede usar: generar, editar y consultar pantallas (nunca borrar ni cambiar la visibilidad). */
export const HERRAMIENTAS_STITCH = [
  'mcp__stitch__generate_screen_from_text', 'mcp__stitch__edit_screens', 'mcp__stitch__list_screens', 'mcp__stitch__get_screen',
] as const;

export interface PuertoStitch {
  /** El servidor MCP para el paso de Carolina. */
  mcp: ServidorMcp;
  /** Crea un proyecto privado en Stitch; devuelve su nombre (projects/<id>). */
  crearProyecto(titulo: string): Promise<string>;
  /** La imagen PNG de una pantalla (projects/<p>/screens/<s>). */
  imagenDePantalla(pantalla: string): Promise<Uint8Array>;
}
