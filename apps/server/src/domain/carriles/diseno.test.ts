import { describe, expect, it } from 'vitest';
import { carpetaDiseno, documentoDiseno, firmaDiseno } from './diseno';

const PANTALLAS = [
  { titulo: 'Catálogo con buscador', archivo: 'pantalla-1.png', pantalla: 'projects/1/screens/a' },
  { titulo: 'Sin resultados', archivo: 'pantalla-2.png', pantalla: 'projects/1/screens/b' },
];
const NF = { id: 'c-9', carrilId: 'nueva_funcion' as const, spec: '## Criterios\nDado un catálogo…', diseno: '## Pantallas\nCatálogo con buscador arriba.', pantallas: PANTALLAS };

describe('el diseño que la fábrica guarda en el repositorio', () => {
  it('va en docs/diseno/ con el nombre de la rama de la corrida (o su id, sin rama)', () => {
    expect(carpetaDiseno('feature/corrida-9-agregar-buscador', 'c-9')).toBe('docs/diseno/corrida-9-agregar-buscador');
    expect(carpetaDiseno('bugfix/corrida-3-total', 'c-3')).toBe('docs/diseno/corrida-3-total');
    expect(carpetaDiseno(undefined, 'c-9')).toBe('docs/diseno/c-9');
  });

  it('diseno.md lleva el pedido, la spec, el diseño y cada pantalla con su imagen', () => {
    const md = documentoDiseno(NF, 'Agregar un buscador al catálogo');
    expect(md.startsWith('# Diseño de la corrida #9\n\nPedido de Johan: «Agregar un buscador al catálogo»\n')).toBe(true);
    expect(md).toContain('Spec de Tiffanni, aprobada por Johan, y diseño de Carolina, con 2 pantallas de Stitch.');
    expect(md).toContain('## Spec\n\n## Criterios\nDado un catálogo…');
    expect(md).toContain('## Diseño\n\n## Pantallas\nCatálogo con buscador arriba.');
    expect(md).toContain('## Pantallas de Stitch\n\n### Catálogo con buscador\n\n![Catálogo con buscador](pantalla-1.png)\n\n### Sin resultados\n\n![Sin resultados](pantalla-2.png)');
    expect(md.endsWith('\n')).toBe(true);
  });

  it('en un Ajuste la spec no pasa por Johan; sin pantallas ni spec, esas partes no salen', () => {
    const md = documentoDiseno({ ...NF, carrilId: 'ajuste', spec: undefined, pantallas: [] }, 'Ordenar por precio');
    expect(md).toContain('Diseño de Carolina.');
    expect(md).not.toContain('aprobada por Johan');
    expect(md).not.toContain('## Spec');
    expect(md).not.toContain('Stitch');
  });

  it('la firma cambia solo si cambian el diseño o las pantallas', () => {
    expect(firmaDiseno(NF)).toBe(firmaDiseno({ ...NF }));
    expect(firmaDiseno(NF)).not.toBe(firmaDiseno({ ...NF, diseno: `${NF.diseno} Con filtros.` }));
    expect(firmaDiseno(NF)).not.toBe(firmaDiseno({ ...NF, pantallas: PANTALLAS.slice(0, 1) }));
  });
});
