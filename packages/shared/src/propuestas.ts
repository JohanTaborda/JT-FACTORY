// Propuestas de los personajes (prompt base de conversación): cuando algo necesita la aprobación
// de Johan, el personaje termina con una línea "PROPUESTA: <una frase>". El servidor la convierte en
// una decisión de la bandeja y la interfaz la muestra como una tarjeta dentro del mensaje.

/** Una línea que empieza con PROPUESTA: (con o sin negritas de Markdown, sin importar mayúsculas). */
const LINEA = /^\s*[*_>-]*\s*propuesta\s*[*_]*\s*:\s*[*_]*\s*(.*?)\s*[*_]*\s*$/i;

/** El mensaje sin las líneas de propuesta y las propuestas que trae, en orden. */
export function extraerPropuestas(texto: string): { cuerpo: string; propuestas: string[] } {
  const propuestas: string[] = [];
  const cuerpo: string[] = [];
  for (const linea of texto.split('\n')) {
    const m = LINEA.exec(linea);
    if (m && m[1]) propuestas.push(m[1]);
    else if (!m) cuerpo.push(linea);
  }
  return { cuerpo: cuerpo.join('\n').trim(), propuestas };
}
