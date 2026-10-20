// Rutas entre zonas sobre el grafo de puntos de paso de layout.json.
// Cada área conecta su `entrada` con el punto de paso del pasillo de la misma `x`; la
// cafetería y la sala de juntas, con el punto más cercano (`p-caf` y `p-junta`). Con tan
// pocos nodos basta una búsqueda en anchura.

import type { AreaId, Punto2, Rect } from '@jt/shared';
import { asientosJunta, cafeteria, entradaDe, layout, puestos, salaJuntas } from '@/plano';

export type ZonaId = AreaId | 'cafeteria' | 'salaJuntas' | 'pasillo';

interface InfoZona { rect: Rect; entrada: Punto2; punto: string; e: ReturnType<typeof entradaDe> }

const posPunto = Object.fromEntries(layout.puntosDePaso.map((p) => [p.id, p.pos])) as Record<string, Punto2>;

function masCercano(p: Punto2) {
  let mejor = layout.puntosDePaso[0];
  for (const w of layout.puntosDePaso) {
    if (Math.hypot(w.pos[0] - p[0], w.pos[1] - p[1]) < Math.hypot(mejor.pos[0] - p[0], mejor.pos[1] - p[1])) mejor = w;
  }
  return mejor.id;
}

/** Punto de paso de una entrada: el de la misma x o, si no hay, el más cercano. */
const puntoDe = (entrada: Punto2) =>
  layout.puntosDePaso.find((p) => Math.abs(p.pos[0] - entrada[0]) < 0.01)?.id ?? masCercano(entrada);

const ZONAS: Partial<Record<ZonaId, InfoZona>> = {};
const registrar = (id: ZonaId, rect: Rect, entrada: Punto2) => {
  ZONAS[id] = { rect, entrada, punto: puntoDe(entrada), e: entradaDe(rect, entrada) };
};
for (const a of layout.areas) registrar(a.id, a.rect, a.entrada);
if (cafeteria.entrada) registrar('cafeteria', cafeteria.rect, cafeteria.entrada);
if (salaJuntas.entrada) registrar('salaJuntas', salaJuntas.rect, salaJuntas.entrada);

const vecinos: Record<string, string[]> = {};
for (const [a, b] of layout.conexiones) {
  (vecinos[a] ??= []).push(b);
  (vecinos[b] ??= []).push(a);
}

function caminoEnGrafo(desde: string, hasta: string): string[] {
  const previo: Record<string, string | null> = { [desde]: null };
  const cola = [desde];
  while (cola.length) {
    const n = cola.shift()!;
    if (n === hasta) break;
    for (const v of vecinos[n] ?? []) if (!(v in previo)) { previo[v] = n; cola.push(v); }
  }
  const camino: string[] = [];
  for (let n: string | null = hasta; n; n = previo[n] ?? null) camino.unshift(n);
  return camino[0] === desde ? camino : [desde, hasta];
}

/** Zona en la que está un punto (interior estricto; los bordes cuentan como pasillo). */
export function zonaDe([x, z]: Punto2): ZonaId {
  for (const [id, info] of Object.entries(ZONAS) as [ZonaId, InfoZona][]) {
    const [x0, z0, x1, z1] = info.rect;
    if (x > x0 + 0.05 && x < x1 - 0.05 && z > z0 + 0.05 && z < z1 - 0.05) return id;
  }
  return 'pasillo';
}

/** Punto justo adentro de la entrada de una zona; ahí termina una caminata entre zonas. */
export function puntoAdentro(zona: ZonaId): Punto2 {
  const info = ZONAS[zona];
  return info ? info.e.adentro : posPunto[layout.puntosDePaso[0].id];
}

const cerca = (a: Punto2, b: Punto2, d = 0.05) => Math.abs(a[0] - b[0]) < d && Math.abs(a[1] - b[1]) < d;

/** Puntos para salir desde `pos` hasta el carril de la entrada de su zona (sin incluir la entrada). */
function salidaInterna(zona: ZonaId, pos: Punto2): Punto2[] {
  const info = ZONAS[zona];
  if (!info) return [];
  const asiento = zona === 'salaJuntas' ? asientosJunta.find((a) => cerca(a.pos, pos)) : undefined;
  if (asiento) return [...asiento.camino].reverse();
  const puesto = puestos.find((p) => cerca(p.pos, pos));
  const base = puesto ? puesto.acceso : pos;
  return [...(puesto ? puesto.salida : []), info.e.carril(base)];
}

/**
 * Ruta de `desde` a `hasta`. `desvio` es un pequeño corrimiento lateral fijo por
 * personaje para que dos figuras no caminen una encima de la otra por el pasillo.
 */
export function ruta(desde: Punto2, hasta: Punto2, desvio = 0): Punto2[] {
  const zA = zonaDe(desde);
  const zB = zonaDe(hasta);
  if (zA === zB && zA !== 'pasillo') {
    return [...salidaInterna(zA, desde), ...salidaInterna(zB, hasta).reverse(), hasta];
  }
  const salida = zA === 'pasillo' ? [] : [...salidaInterna(zA, desde), ZONAS[zA]!.entrada];
  const llegada = zB === 'pasillo' ? [] : [ZONAS[zB]!.entrada, ...salidaInterna(zB, hasta).reverse()];
  const pA = zA === 'pasillo' ? masCercano(desde) : ZONAS[zA]!.punto;
  const pB = zB === 'pasillo' ? masCercano(hasta) : ZONAS[zB]!.punto;
  const medio = caminoEnGrafo(pA, pB).map((id) => [posPunto[id][0], posPunto[id][1] + desvio] as Punto2);
  return [...salida, ...medio, ...llegada, hasta];
}
