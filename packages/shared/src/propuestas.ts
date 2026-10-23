// Marcas de los personajes en sus mensajes (prompt base de conversación y turnos de junta):
// - "PROPUESTA: <una frase>": algo que necesita la aprobación de Johan. En el chat crea una decisión;
//   en una junta se junta con las demás al terminar ("Propuestas de la junta").
// - "PREGUNTA PARA JOHAN: <una pregunta>" (solo en juntas): algo que Johan debe confirmar ahí mismo.
// La interfaz las muestra como tarjetas dentro del mensaje.

/** Una línea que empieza con PROPUESTA: (con o sin negritas de Markdown, sin importar mayúsculas). */
const PROPUESTA = /^\s*[*_>-]*\s*propuesta\s*[*_]*\s*:\s*[*_]*\s*(.*?)\s*[*_]*\s*$/i;
/** Una línea que empieza con PREGUNTA PARA JOHAN: (igual de flexible). */
const PREGUNTA = /^\s*[*_>-]*\s*pregunta\s+para\s+johan\s*[*_]*\s*:\s*[*_]*\s*(.*?)\s*[*_]*\s*$/i;

/** El mensaje sin las líneas marcadas, sus propuestas y sus preguntas para Johan, en orden. */
export function extraerMarcas(texto: string): { cuerpo: string; propuestas: string[]; preguntas: string[] } {
  const propuestas: string[] = [];
  const preguntas: string[] = [];
  const cuerpo: string[] = [];
  for (const linea of texto.split('\n')) {
    const p = PROPUESTA.exec(linea);
    const q = p ? null : PREGUNTA.exec(linea);
    if (p?.[1]) propuestas.push(p[1]);
    else if (q?.[1]) preguntas.push(q[1]);
    else if (!p && !q) cuerpo.push(linea);
  }
  return { cuerpo: cuerpo.join('\n').trim(), propuestas, preguntas };
}

/** El mensaje sin las líneas de propuesta y las propuestas que trae, en orden. */
export function extraerPropuestas(texto: string): { cuerpo: string; propuestas: string[] } {
  const { cuerpo, propuestas } = extraerMarcas(texto);
  return { cuerpo, propuestas };
}
