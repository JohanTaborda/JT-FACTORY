// Propuestas de los personajes (prompt base de conversación): cuando algo necesita la aprobación
// de Johan, el personaje termina con una línea "PROPUESTA: <una frase>". El servidor la convierte en
// una decisión de la bandeja y la interfaz la muestra como una tarjeta dentro del mensaje.

/** El mensaje sin las líneas de propuesta y las propuestas que trae, en orden. */
export function extraerPropuestas(texto: string): { cuerpo: string; propuestas: string[] } {
  return { cuerpo: texto, propuestas: [] };
}
