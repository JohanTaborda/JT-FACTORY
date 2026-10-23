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

/** Un campo del bloque <trabajo> de un perfil ("Dominio técnico: …"), con sus líneas de continuación. */
function campoDelPerfil(perfil: string, nombre: string): string | null {
  const trabajo = /<trabajo>([\s\S]*?)<\/trabajo>/.exec(perfil)?.[1] ?? perfil;
  const lineas = trabajo.split('\n');
  const i = lineas.findIndex((l) => l.startsWith(`${nombre}:`));
  if (i < 0) return null;
  const campo = [lineas[i]];
  for (const l of lineas.slice(i + 1)) {
    if (!l.trim() || l.startsWith('- ') || /^[\p{Lu}][\p{L} ]{1,40}:/u.test(l)) break;
    campo.push(l);
  }
  return campo.join('\n').trim();
}

/**
 * Prompt de sistema corto para la revisión de aclaraciones: quién es (nombre, cargo y área), su
 * dominio técnico y su punto de control. Sin el prompt base de conversación ni el bloque
 * <conversacion> (tono, prioridades): la revisión solo devuelve un JSON corto.
 */
export function sistemaRevision(perfil: string, { nombre, cargo, areaId }: { nombre: string; cargo: string; areaId: string }): string {
  return [
    `Eres ${nombre}, ${cargo}, del área ${areaId} de JT Factory.`,
    campoDelPerfil(perfil, 'Dominio técnico'),
    campoDelPerfil(perfil, 'Punto de control'),
  ].filter(Boolean).join('\n') + '\n';
}
