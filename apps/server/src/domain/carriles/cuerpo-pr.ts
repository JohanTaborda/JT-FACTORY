/**
 * GitHub rechaza el cuerpo de un PR de más de 65.536 caracteres. La spec, el diseño y el plan
 * pueden llegar a 30.000 cada uno, así que el cuerpo se recorta con margen antes de enviarlo.
 */
export const MAX_CUERPO_PR = 60_000;

const NOTA = '\n\n… (recortado por el límite de GitHub; el texto completo está en la fábrica)';
const MINIMO = 1_000;

/** Recorta las secciones más largas hasta que el cuerpo quepa; conserva los títulos, los pasos y el pie. */
export function limitarCuerpoPr(cuerpo: string, max = MAX_CUERPO_PR): string {
  if (cuerpo.length <= max) return cuerpo;
  // Bloques: el resumen, cada sección "## …" y el pie "---".
  const bloques = cuerpo.split(/\n\n(?=## |---\n)/);
  const recortados = new Set<number>();
  const total = () => bloques.reduce((n, b) => n + b.length, 0) + (bloques.length - 1) * 2;
  while (total() > max) {
    let i = -1;
    for (let j = 0; j < bloques.length; j++) if (bloques[j]!.length > MINIMO + NOTA.length && (i < 0 || bloques[j]!.length > bloques[i]!.length)) i = j;
    if (i < 0) break;
    const base = recortados.has(i) ? bloques[i]!.slice(0, -NOTA.length) : bloques[i]!;
    const largo = Math.max(MINIMO, base.length - (total() - max) - (recortados.has(i) ? 0 : NOTA.length));
    bloques[i] = base.slice(0, largo).trimEnd() + NOTA;
    recortados.add(i);
  }
  const r = bloques.join('\n\n');
  return r.length <= max ? r : r.slice(0, max);
}
