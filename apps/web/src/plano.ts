// Geometría del plano leída de data/layout.json y data/muebles.json.
// Ningún componente escribe coordenadas a mano: todo sale de aquí.

import type { AreaId, DecoracionArea, Layout, LayoutArea, LayoutSalaJuntas, LayoutZonaPunto, LayoutZonaRect, Muebles, PropArea, Punto2, Rect } from '@jt/shared';
import layoutJson from '@data/layout.json';
import mueblesJson from '@data/muebles.json';

export const layout = layoutJson as unknown as Layout;
export const muebles = mueblesJson as unknown as Muebles;

export const PLANTA = layout.planta;
export const CENTRO: [number, number, number] = [PLANTA.ancho / 2, 0, PLANTA.fondo / 2];

const grados = (g: number) => (g * Math.PI) / 180;

export const rectCentro = ([x0, z0, x1, z1]: Rect): Punto2 => [(x0 + x1) / 2, (z0 + z1) / 2];
export const rectTam = ([x0, z0, x1, z1]: Rect): Punto2 => [x1 - x0, z1 - z0];

export const areasLayout: Record<AreaId, LayoutArea> = Object.fromEntries(
  layout.areas.map((a) => [a.id, a]),
) as Record<AreaId, LayoutArea>;

export const zonaRect = (id: string) =>
  layout.zonasComunes.find((z): z is LayoutZonaRect => z.id === id && 'rect' in z)!;
export const zonaPunto = (id: string) =>
  layout.zonasComunes.find((z): z is LayoutZonaPunto => z.id === id && 'pos' in z)!;

export const cafeteria = zonaRect('cafeteria');
export const pasillo = zonaRect('pasillo');
export const pantallaCentral = zonaPunto('pantalla');
export const salaJuntas = zonaRect('salaJuntas') as LayoutSalaJuntas;

/** Dirección hacia la que mira algo con rotación `rotY` (radianes): 0 = +z. */
export const frente = (rotY: number): Punto2 => [Math.sin(rotY), Math.cos(rotY)];
/** Lado derecho de quien mira con rotación `rotY`. */
export const lateral = (rotY: number): Punto2 => [Math.cos(rotY), -Math.sin(rotY)];

export interface PuestoPlano {
  id: string;
  areaId: AreaId;
  pos: Punto2;
  rotY: number;          // radianes
  para?: string;
  /** Punto de pie junto a la silla, por donde se entra y se sale del puesto. */
  acceso: Punto2;
  /** Puntos desde la silla hasta el acceso (el último es el acceso). */
  salida: Punto2[];
}

/** Distancia del escritorio al centro del puesto, hacia el frente. */
export const DESK_OFFSET = 0.6;

export const puestos: PuestoPlano[] = layout.areas.flatMap((a) =>
  a.puestos.map((p) => {
    const rotY = grados(muebles.orientacionPuestos[p.id] ?? 0);
    const [lx, lz] = lateral(rotY);
    // El acceso queda al costado de la silla, del lado más cercano a la entrada.
    const haciaEntrada = (a.entrada[0] - p.pos[0]) * lx + (a.entrada[1] - p.pos[1]) * lz;
    const s = haciaEntrada < 0 ? -1 : 1;
    const salida: Punto2[] = muebles.accesos?.[p.id] ?? [[p.pos[0] + lx * s, p.pos[1] + lz * s]];
    return { id: p.id, areaId: a.id, pos: p.pos, rotY, para: p.para, acceso: salida[salida.length - 1], salida };
  }),
);

export const puestoPorId: Record<string, PuestoPlano> = Object.fromEntries(puestos.map((p) => [p.id, p]));

/**
 * Cómo se entra a una zona desde el pasillo: por un lado horizontal (áreas, eje z) o
 * vertical (cafetería y sala de juntas, eje x), y hacia qué sentido queda el interior.
 */
export function entradaDe(rect: Rect, entrada: Punto2) {
  const [x0, , x1, z1] = rect;
  const vertical = Math.abs(entrada[0] - x0) < 0.01 || Math.abs(entrada[0] - x1) < 0.01;
  const sentido = vertical ? (Math.abs(entrada[0] - x1) < 0.01 ? -1 : 1) : (entrada[1] >= z1 - 0.01 ? -1 : 1);
  /** Punto del carril interior (a 0,8 m de la entrada) a la altura de `p`. */
  const carril = (p: Punto2): Punto2 => (vertical ? [entrada[0] + sentido * 0.8, p[1]] : [p[0], entrada[1] + sentido * 0.8]);
  return { vertical, sentido, carril, adentro: carril(entrada) };
}

/** Lugares de pie arriba y abajo de cada mesa de la cafetería (las sillas van a los lados). */
export const lugaresCafeteria: { pos: Punto2; mira: Punto2 }[] = (cafeteria.mesas ?? []).flatMap((m) => [
  { pos: [m[0], m[1] - 1.0] as Punto2, mira: m },
  { pos: [m[0], m[1] + 1.0] as Punto2, mira: m },
]);

export interface AsientoJunta {
  id: string;
  pos: Punto2;
  rotY: number;          // mira al centro de la mesa
  para?: string;
  /** Puntos desde el carril de la entrada hasta el asiento, rodeando la mesa. */
  camino: Punto2[];
}

/** Asientos de la sala de juntas con su orientación y el camino que rodea la mesa. */
export const asientosJunta: AsientoJunta[] = (() => {
  const { mesa, asientos, rect, entrada } = salaJuntas;
  const [cx, cz] = mesa.centro;
  const { adentro, sentido } = entradaDe(rect, entrada!);
  const carrilX = entrada![0] + sentido * 0.45;               // carril entre la pared de la puerta y las sillas
  const arriba = cz - mesa.largo / 2 - 1.6;                   // pasillo detrás de la cabecera
  const abajo = cz + mesa.largo / 2 + 1.6;
  const ladoLejano = cx + (cx - carrilX);                     // carril del lado opuesto a la puerta
  return asientos.map((a) => {
    const [x, z] = a.pos;
    const rotY = Math.atan2(cx - x, cz - z);
    const extremoZ = z < cz ? arriba : abajo;
    const enLado = Math.abs(x - cx) > mesa.ancho / 2;          // asiento a un costado de la mesa
    const ladoPuerta = enLado && Math.sign(x - cx) === Math.sign(carrilX - cx);
    let camino: Punto2[];
    if (ladoPuerta) camino = [[carrilX, adentro[1]], [carrilX, z]];
    else if (enLado) camino = [[carrilX, adentro[1]], [carrilX, extremoZ], [ladoLejano, extremoZ], [ladoLejano, z]];
    else camino = [[carrilX, adentro[1]], [carrilX, extremoZ], [x, extremoZ]];
    return { id: a.id, pos: a.pos, rotY, para: a.para, camino };
  });
})();

/** Límites de la cámara (la terraza más un margen). */
export const LIMITES = { x0: -2, z0: -2, x1: PLANTA.ancho + 2, z1: PLANTA.fondo + 2 };

export const grad = grados;

/** Asiento de un participante de la junta: Johan en la cabecera y el resto en orden de convocatoria. */
export function asientoDe(participantes: string[], id: string): AsientoJunta | undefined {
  const propio = asientosJunta.find((a) => a.para === id);
  if (propio) return propio;
  return asientosJunta.filter((a) => !a.para)[participantes.indexOf(id)];
}

/** Área en la que queda un punto del plano (null si está en el pasillo o una zona común). */
export const areaDe = ([x, z]: Punto2): AreaId | null =>
  layout.areas.find((a) => x >= a.rect[0] && x <= a.rect[2] && z >= a.rect[1] && z <= a.rect[3])?.id ?? null;

/** Objetos que se construyen en código (el resto de la decoración son modelos del Furniture Kit). */
export const PROPS_AREA = new Set<PropArea>([
  'rack', 'bandejaCables', 'carrete', 'firewall', 'extintor', 'semaforo', 'dispositivos',
  'caballete', 'muestrario', 'archivador', 'cajas', 'cajaFuerte', 'balanza', 'gong', 'trofeo', 'globo',
  'canaleta', 'taza', 'lupa', 'lupaGrande', 'carpetas', 'mesaDibujo', 'maquetas', 'escudo',
  'audifonos', 'cartel', 'calculadora', 'cuadroGrafica', 'baliza', 'luzEstado',
] satisfies PropArea[]);
export const esPropArea = (objeto: string): objeto is PropArea => PROPS_AREA.has(objeto as PropArea);

/** Decoración de todas las áreas (campo `decoracion` de cada área en layout.json). */
export const decoracionAreas: DecoracionArea[] = layout.areas.flatMap((a) => a.decoracion ?? []);

/**
 * Punto de entrega de un área: la bandeja va en el punto `entrega` del layout y quien entrega
 * se para a su lado, del lado de la entrada, mirándola.
 */
export function puntoEntrega(areaId: AreaId): { bandeja: Punto2; lugar: Punto2 } {
  const a = areasLayout[areaId];
  const lado = Math.sign(a.entrada[0] - a.entrega[0]) || -1;
  return { bandeja: a.entrega, lugar: [a.entrega[0] + lado * 0.55, a.entrega[1]] };
}
