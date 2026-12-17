// Las respuestas estructuradas de Claude: el JSON viene a veces entre ```json … ``` o con texto
// alrededor; se toma el primer objeto completo.

/** El primer objeto JSON de un texto, o null si no hay uno válido. */
export function extraerJson(texto: string): unknown {
  const inicio = texto.indexOf('{');
  const fin = texto.lastIndexOf('}');
  if (inicio < 0 || fin <= inicio) return null;
  try { return JSON.parse(texto.slice(inicio, fin + 1)); } catch { return null; }
}
