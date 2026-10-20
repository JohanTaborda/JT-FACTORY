// Forma de los archivos de datos del plano: data/layout.json y data/muebles.json.
// Medidas en metros. x va de izquierda a derecha y z de arriba hacia abajo en el plano.
// Los rectángulos son [x0, z0, x1, z1].

import type { AreaId } from './modelo';

export type Rect = [number, number, number, number];
export type Punto2 = [number, number];

export interface LayoutPuesto {
  id: string;
  pos: Punto2;
  para?: string;                  // id del personaje fijo del puesto
}

export interface LayoutArea {
  id: AreaId;
  rect: Rect;
  entrada: Punto2;
  /** Punto junto a la entrada con la bandeja donde se deja el trabajo que llega de otras áreas. */
  entrega: Punto2;
  vidrio?: boolean;
  puestos: LayoutPuesto[];
  /** Objetos propios del área (muebles del kit u objetos construidos en código). */
  decoracion?: DecoracionArea[];
}

export interface LayoutZonaRect { id: string; rect: Rect; entrada?: Punto2; vidrio?: boolean; mesas?: Punto2[] }

/** Sala de juntas: mesa en el centro y asientos alrededor (la cabecera es de Johan). */
export interface LayoutSalaJuntas extends LayoutZonaRect {
  mesa: { centro: Punto2; ancho: number; largo: number };
  asientos: { id: string; pos: Punto2; para?: string }[];
}
export interface LayoutZonaPunto { id: string; pos: Punto2; ancho: number }
export type LayoutZonaComun = LayoutZonaRect | LayoutSalaJuntas | LayoutZonaPunto;

export interface Layout {
  planta: { ancho: number; fondo: number };
  areas: LayoutArea[];
  zonasComunes: LayoutZonaComun[];
  puntosDePaso: { id: string; pos: Punto2 }[];
  conexiones: [string, string][];
}

/** Modelos del Furniture Kit disponibles en apps/web/public/models/. */
export type ModeloMueble =
  | 'desk' | 'chairDesk' | 'computerScreen' | 'computerKeyboard' | 'laptop'
  | 'pottedPlant' | 'plantSmall1' | 'plantSmall2' | 'bookcaseOpen' | 'bookcaseClosedWide'
  | 'tableRound' | 'chair' | 'kitchenCoffeeMachine' | 'kitchenBar' | 'kitchenFridgeSmall'
  | 'loungeSofa' | 'loungeChair' | 'tableCoffee' | 'trashcan'
  | 'deskGrande';                // el mismo escritorio del kit, más grande (Gerencia)

/** Objetos de área que el Furniture Kit no trae; se construyen en código. */
export type PropArea =
  | 'rack' | 'bandejaCables' | 'carrete' | 'firewall' | 'extintor' | 'semaforo' | 'dispositivos'
  | 'caballete' | 'muestrario' | 'archivador' | 'cajas' | 'cajaFuerte' | 'balanza' | 'gong' | 'trofeo' | 'globo'
  | 'canaleta' | 'taza' | 'lupa' | 'lupaGrande' | 'carpetas' | 'mesaDibujo' | 'maquetas' | 'escudo'
  | 'audifonos' | 'cartel' | 'calculadora' | 'cuadroGrafica'
  // Detalles animados que leen el estado:
  | 'baliza'        // Auditoría: se enciende en rojo con hallazgos nuevos
  | 'luzEstado';    // DevSecOps: luz del servidor verde o roja

export interface MuebleColocado {
  modelo: ModeloMueble;
  pos: Punto2;
  rotY?: number;                  // grados; 0 = frente hacia +z
  y?: number;                     // altura de apoyo (por ejemplo, sobre un mostrador)
}

/** Un objeto de decoración de un área: un modelo del Furniture Kit o un objeto hecho en código. */
export interface DecoracionArea {
  objeto: ModeloMueble | PropArea;
  pos: Punto2;
  rotY?: number;                  // grados; 0 = frente hacia +z
  y?: number;                     // altura de apoyo
}

export interface Tablero {
  pos: Punto2;
  rotY?: number;                  // grados; 0 = la cara mira hacia +z
  ancho: number;
  tipo: 'pizarra' | 'pantalla';
  titulo: string;
}

export interface Muebles {
  /** Rotación de cada puesto en grados (0 = la figura mira hacia +z). */
  orientacionPuestos: Record<string, number>;
  /**
   * Camino de salida de un puesto cuando el acceso automático (al costado de la silla) cruzaría
   * un escritorio: puntos desde la silla hasta el carril; el último es el acceso.
   */
  accesos?: Record<string, Punto2[]>;
  /** Letrero sobre poste de cada área. */
  letreros: Record<AreaId, Punto2>;
  letreroCafeteria: Punto2;
  letreroSalaJuntas: Punto2;
  /** Pared de marca con el nombre de la empresa. */
  paredMarca: { pos: Punto2; ancho: number; rotY?: number };
  /** Decoración de las zonas comunes (cafetería, sala de juntas y pasillo). */
  decoracion: MuebleColocado[];
  /** Escritorios especiales: monitores dobles por área y escritorios grandes por puesto. */
  escritorios?: { monitoresDobles?: AreaId[]; grandes?: string[] };
  /** Pizarras y pantallas de cada área (se abren con un clic). */
  tableros: Tablero[];
  /** Árboles del jardín, fuera de la terraza. */
  arboles: { pos: Punto2; tipo: 'cono' | 'esfera'; escala: number }[];
}
