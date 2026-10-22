// Historial corto de una conversación: viajan los últimos mensajes (hasta maxMensajes y dentro del
// presupuesto del historial); lo anterior viaja como un resumen.
import type { Mensaje, PresupuestoTokens } from '@jt/shared';
import { estimarTokens } from './prompt';

export function ventanaHistorial(mensajes: Mensaje[], p: PresupuestoTokens): { recientes: Mensaje[]; anteriores: Mensaje[] } {
  let desde = Math.max(0, mensajes.length - p.maxMensajes);
  const tokens = (desdeI: number) => estimarTokens(mensajes.slice(desdeI).map((m) => m.texto).join('\n'));
  while (desde < mensajes.length - 1 && tokens(desde) > p.historial) desde++;
  return { recientes: mensajes.slice(desde), anteriores: mensajes.slice(0, desde) };
}

/** El historial en el mensaje: el resumen de lo anterior y quién dijo qué. */
export function formatearHistorial(resumen: string | undefined, recientes: Mensaje[], nombre: string): string {
  const partes: string[] = [];
  if (resumen) partes.push(`<resumen_anterior>\n${resumen}\n</resumen_anterior>`);
  if (recientes.length) {
    partes.push(`<mensajes>\n${recientes.map((m) => `${m.rol === 'gerente' ? 'Johan' : nombre}: ${m.texto}`).join('\n')}\n</mensajes>`);
  }
  return partes.join('\n');
}
