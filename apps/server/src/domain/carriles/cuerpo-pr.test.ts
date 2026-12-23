import { describe, expect, it } from 'vitest';
import { limitarCuerpoPr, MAX_CUERPO_PR } from './cuerpo-pr';

const seccion = (titulo: string, largo: number) => `## ${titulo}\n\n${'a'.repeat(largo)}`;
const armar = (...partes: string[]) => partes.join('\n\n');

describe('el cuerpo del PR cabe en GitHub', () => {
  it('un cuerpo corto queda igual', () => {
    const cuerpo = armar('Resumen.', seccion('Spec', 100), '---\nCorrida 3 de JT Factory');
    expect(limitarCuerpoPr(cuerpo)).toBe(cuerpo);
  });

  it('un cuerpo largo recorta las secciones más largas y conserva todos los títulos y el pie', () => {
    const cuerpo = armar('Resumen de Luisa.', seccion('Spec', 29_000), seccion('Diseño', 29_000), seccion('Plan técnico', 29_000),
      seccion('Pasos de la corrida', 2_000), '## Excepciones autorizadas por Johan\n\n- algo', '---\nCorrida 14 de JT Factory · Petición: «landing»');
    const r = limitarCuerpoPr(cuerpo);
    expect(r.length).toBeLessThanOrEqual(MAX_CUERPO_PR);
    expect(MAX_CUERPO_PR).toBeLessThan(65_536);
    for (const t of ['Resumen de Luisa.', '## Spec', '## Diseño', '## Plan técnico', '## Pasos de la corrida', '## Excepciones autorizadas por Johan', '- algo'])
      expect(r).toContain(t);
    expect(r.endsWith('---\nCorrida 14 de JT Factory · Petición: «landing»')).toBe(true);
    expect(r).toContain('(recortado por el límite de GitHub');
    // Los pasos, más cortos, no se tocan.
    expect(r).toContain(seccion('Pasos de la corrida', 2_000));
  });

  it('aunque una sola sección sea enorme, el resultado cabe', () => {
    const r = limitarCuerpoPr(armar('Resumen.', seccion('Spec', 200_000), '---\nCorrida 1'));
    expect(r.length).toBeLessThanOrEqual(MAX_CUERPO_PR);
    expect(r).toContain('## Spec');
    expect(r.endsWith('---\nCorrida 1')).toBe(true);
  });
});
