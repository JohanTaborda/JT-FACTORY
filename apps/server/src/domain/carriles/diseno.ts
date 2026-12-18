// El diseño que la fábrica guarda en el repositorio, junto al código: la spec de Tiffanni, el diseño
// de Carolina y sus pantallas de Stitch en docs/diseno/<rama>/. Lo escribe la fábrica (no Carolina,
// cuyo paso es de solo lectura) en el primer paso que trabaja en la copia después del diseño, así
// solo entra el diseño aprobado y nunca un borrador.
import { numeroDeCorrida, type Corrida } from '@jt/shared';

type ConDiseno = Pick<Corrida, 'id' | 'carrilId' | 'spec' | 'pantallas'> & { diseno: string };

/** La carpeta del diseño en el repositorio: el nombre de la rama de la corrida (o su id, sin rama). */
export const carpetaDiseno = (rama: string | undefined, corridaId: string) => `docs/diseno/${rama?.split('/').pop() || corridaId}`;

/** diseno.md: el pedido, la spec, el diseño y cada pantalla con su imagen (en la misma carpeta). */
export function documentoDiseno(c: ConDiseno, pedido: string): string {
  const pantallas = c.pantallas ?? [];
  const autores = [
    c.spec ? `Spec de Tiffanni${c.carrilId === 'nueva_funcion' ? ', aprobada por Johan,' : ''} y diseño de Carolina` : 'Diseño de Carolina',
    pantallas.length ? `, con ${pantallas.length} pantalla${pantallas.length === 1 ? '' : 's'} de Stitch.` : '.',
  ].join('');
  const partes = [
    `# Diseño de la corrida #${numeroDeCorrida(c.id)}`,
    `Pedido de Johan: «${pedido.trim()}»`,
    `${autores} Lo guardó JT Factory en la rama de la corrida.`,
    ...(c.spec ? [`## Spec\n\n${c.spec.trim()}`] : []),
    `## Diseño\n\n${c.diseno.trim()}`,
    ...(pantallas.length ? [`## Pantallas de Stitch\n\n${pantallas.map((p) => `### ${p.titulo}\n\n![${p.titulo}](${p.archivo})`).join('\n\n')}`] : []),
  ];
  return `${partes.join('\n\n')}\n`;
}

/** Identifica la versión del diseño (texto y pantallas): si cambia, se vuelve a guardar. */
export function firmaDiseno(c: Pick<ConDiseno, 'diseno' | 'pantallas'>): string {
  const texto = `${c.diseno}\n${(c.pantallas ?? []).map((p) => `${p.archivo}:${p.pantalla}`).join(',')}`;
  let h = 5381;
  for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0;
  return `${texto.length.toString(36)}-${h.toString(36)}`;
}
