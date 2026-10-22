// Prompt de sistema de un personaje (sección "Perfiles y prompts de los personajes"): el prompt
// base de conversación, con su nombre y cargo, y su perfil con los bloques <trabajo> y
// <conversacion>. Los textos viven en data/prompts/; aquí solo se arman.

/** Tokens aproximados de un texto (unos 4 caracteres por token), para respetar los presupuestos. */
export const estimarTokens = (texto: string) => Math.ceil(texto.length / 4);

/** Caracteres que caben en un presupuesto de tokens. */
export const caracteresDe = (tokens: number) => tokens * 4;

export function armarSistema(base: string, perfil: string, { nombre, cargo }: { nombre: string; cargo: string }): string {
  const encabezado = base.replaceAll('{{nombre}}', nombre).replaceAll('{{cargo}}', cargo).trim();
  return `${encabezado}\n\n${perfil.trim()}\n`;
}
