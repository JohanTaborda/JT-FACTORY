// Muebles del Furniture Kit de Kenney con instancing: cada modelo se dibuja una vez por
// pieza (material) para todas sus copias. Las posiciones salen del plano: escritorios y
// sillas de cada puesto, mesas de la cafetería y la decoración de data/muebles.json.

import { useLayoutEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { Box3, BufferGeometry, Color, Float32BufferAttribute, InstancedMesh, Material, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { ModeloMueble } from '@jt/shared';
import { cafeteria, decoracionAreas, DESK_OFFSET, esPropArea, frente, grad, lateral, muebles, puestos } from '@/plano';

const sinRaycast = () => null;

/**
 * Tamaño final de cada modelo en metros. `alto` fija la escala; `ancho` y `fondo`, si
 * están, estiran esos ejes. `giro` (grados) corrige hacia dónde mira el modelo original.
 */
const CATALOGO: Record<ModeloMueble, { alto: number; ancho?: number; fondo?: number; giro?: number }> = {
  desk: { alto: 0.68, ancho: 1.5, fondo: 0.74 },
  deskGrande: { alto: 0.68, ancho: 1.9, fondo: 0.9 },
  chairDesk: { alto: 1.0 },
  computerScreen: { alto: 0.46 },
  computerKeyboard: { alto: 0.04, ancho: 0.46 },
  laptop: { alto: 0.26 },
  pottedPlant: { alto: 1.25 },
  plantSmall1: { alto: 0.3 },
  plantSmall2: { alto: 0.3 },
  bookcaseOpen: { alto: 1.75 },
  bookcaseClosedWide: { alto: 1.6 },
  tableRound: { alto: 0.74 },
  chair: { alto: 0.95 },
  kitchenCoffeeMachine: { alto: 0.36 },
  kitchenBar: { alto: 0.84 },
  kitchenFridgeSmall: { alto: 1.2 },
  loungeSofa: { alto: 0.85 },
  loungeChair: { alto: 0.85 },
  tableCoffee: { alto: 0.4 },
  trashcan: { alto: 0.6 },
};

export const ALTO_ESCRITORIO = CATALOGO.desk.alto;

/** Archivo GLB de cada modelo (algunos reutilizan el mismo con otro tamaño). */
const archivo = (m: ModeloMueble) => (m === 'deskGrande' ? 'desk' : m);

export interface Colocacion {
  modelo: ModeloMueble; x: number; z: number; y: number; rotY: number;
  /** Puesto al que pertenece un monitor o un portátil: su pantalla se enciende según quién lo ocupa. */
  puestoId?: string;
}

/** Muebles del kit usados como decoración: los de cada área (layout.json) y los de las zonas comunes. */
const muebleDecoracion = () => [
  ...decoracionAreas.flatMap((d) => (esPropArea(d.objeto) ? [] : [{ modelo: d.objeto as ModeloMueble, pos: d.pos, rotY: d.rotY, y: d.y }])),
  ...muebles.decoracion,
];

/** Todas las colocaciones de muebles, derivadas de los datos del plano. */
export function colocaciones(): Colocacion[] {
  const lista: Colocacion[] = [];
  for (const p of puestos) {
    const [fx, fz] = frente(p.rotY);
    const dx = p.pos[0] + fx * DESK_OFFSET;
    const dz = p.pos[1] + fz * DESK_OFFSET;
    const grande = muebles.escritorios?.grandes?.includes(p.id);
    const doble = muebles.escritorios?.monitoresDobles?.includes(p.areaId);
    lista.push({ modelo: grande ? 'deskGrande' : 'desk', x: dx, z: dz, y: 0, rotY: p.rotY });
    lista.push({ modelo: 'chairDesk', x: p.pos[0] - fx * 0.12, z: p.pos[1] - fz * 0.12, y: 0, rotY: p.rotY });
    if (p.id === 'ger-johan') {
      lista.push({ modelo: 'laptop', x: dx, z: dz, y: ALTO_ESCRITORIO, rotY: p.rotY + Math.PI, puestoId: p.id });
    } else {
      if (doble) {
        // Monitores dobles, un poco girados hacia quien trabaja.
        const [lx, lz] = lateral(p.rotY);
        for (const l of [-1, 1]) {
          lista.push({ modelo: 'computerScreen', x: dx + fx * 0.16 + lx * l * 0.33, z: dz + fz * 0.16 + lz * l * 0.33, y: ALTO_ESCRITORIO, rotY: p.rotY + Math.PI + l * 0.22, puestoId: p.id });
        }
      } else {
        lista.push({ modelo: 'computerScreen', x: dx + fx * 0.16, z: dz + fz * 0.16, y: ALTO_ESCRITORIO, rotY: p.rotY + Math.PI, puestoId: p.id });
      }
      lista.push({ modelo: 'computerKeyboard', x: dx - fx * 0.14, z: dz - fz * 0.14, y: ALTO_ESCRITORIO, rotY: p.rotY + Math.PI });
    }
  }
  for (const [mx, mz] of cafeteria.mesas ?? []) {
    lista.push({ modelo: 'tableRound', x: mx, z: mz, y: 0, rotY: 0 });
    // Las sillas van a los lados; arriba y abajo de la mesa se toma el café de pie.
    lista.push({ modelo: 'chair', x: mx - 0.85, z: mz, y: 0, rotY: Math.PI / 2 });
    lista.push({ modelo: 'chair', x: mx + 0.85, z: mz, y: 0, rotY: -Math.PI / 2 });
  }
  for (const d of muebleDecoracion()) {
    lista.push({ modelo: d.modelo, x: d.pos[0], z: d.pos[1], y: d.y ?? 0, rotY: grad(d.rotY ?? 0) });
  }
  return lista;
}

interface Pieza { geometry: BufferGeometry; material: Material }

/** Aplana el modelo en piezas por material, centradas en x/z, apoyadas en y = 0 y a escala. */
function prepararPiezas(escena: Object3D, modelo: ModeloMueble): Pieza[] {
  const c = CATALOGO[modelo];
  escena.updateWorldMatrix(true, true);
  const piezas: Pieza[] = [];
  const giro = new Matrix4().makeRotationY(grad(c.giro ?? 0));
  escena.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld).applyMatrix4(giro);
    if (mats.length === 1) piezas.push({ geometry: geo, material: mats[0] });
    else for (const g of m.geometry.groups) {
      const parte = geo.clone();
      parte.setDrawRange(g.start, g.count);
      piezas.push({ geometry: parte, material: mats[g.materialIndex ?? 0] });
    }
  });
  const caja = new Box3();
  piezas.forEach((p) => { p.geometry.computeBoundingBox(); caja.union(p.geometry.boundingBox!); });
  const tam = caja.getSize(new Vector3());
  const centro = caja.getCenter(new Vector3());
  const s = c.alto / tam.y;
  const escala = new Vector3(c.ancho ? c.ancho / tam.x : s, s, c.fondo ? c.fondo / tam.z : s);
  const ajuste = new Matrix4().makeScale(escala.x, escala.y, escala.z)
    .multiply(new Matrix4().makeTranslation(-centro.x, -caja.min.y, -centro.z));
  piezas.forEach((p) => p.geometry.applyMatrix4(ajuste));
  return piezas;
}

/** Separación de la pantalla sobre el modelo, para que no parpadee con su cara (metros). */
const SOBRE_PANTALLA = 0.003;

/**
 * La pantalla de un monitor o un portátil del kit, relativa al modelo: es su pieza plana más grande
 * que mira hacia el frente (no hacia arriba, como el teclado del portátil). Devuelve esa cara con
 * UV de 0 a 1, en las coordenadas del mueble ya preparado (escala, giro y centro), así se coloca con
 * la misma posición y el mismo giro que el mueble, sin coordenadas escritas a mano.
 */
export function geometriaPantalla(escena: Object3D, modelo: ModeloMueble): BufferGeometry | null {
  let mejor: { vertices: Vector3[]; triangulos: number[]; normal: Vector3; area: number } | null = null;
  for (const { geometry: g } of prepararPiezas(escena, modelo)) {
    const pos = g.getAttribute('position');
    const indice = g.getIndex();
    const total = indice ? indice.count : pos.count;
    const fin = Math.min(total, g.drawRange.start + g.drawRange.count);
    const ids: number[] = [];
    for (let i = g.drawRange.start; i < fin; i++) ids.push(indice ? indice.getX(i) : i);
    const normal = new Vector3();
    let area = 0;
    let plana = ids.length >= 3;
    for (let k = 0; k + 2 < ids.length && plana; k += 3) {
      const [a, b, c] = [ids[k], ids[k + 1], ids[k + 2]].map((j) => new Vector3().fromBufferAttribute(pos, j));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      area += n.length() / 2;
      n.normalize();
      if (!k) normal.copy(n);
      else if (n.dot(normal) < 0.98) plana = false;
    }
    if (!plana || Math.abs(normal.y) > 0.6 || (mejor && area <= mejor.area)) continue;
    const unicos = [...new Set(ids)];
    mejor = {
      vertices: unicos.map((j) => new Vector3().fromBufferAttribute(pos, j)),
      triangulos: ids.map((j) => unicos.indexOf(j)),
      normal,
      area,
    };
  }
  if (!mejor) return null;
  // Ejes de la cara vista de frente: derecha (horizontal) y arriba.
  const derecha = new Vector3(0, 1, 0).cross(mejor.normal).normalize();
  const arriba = mejor.normal.clone().cross(derecha).normalize();
  const us = mejor.vertices.map((v) => v.dot(derecha));
  const vs = mejor.vertices.map((v) => v.dot(arriba));
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(mejor.vertices.flatMap((v) => v.clone().addScaledVector(mejor!.normal, SOBRE_PANTALLA).toArray()), 3));
  geo.setAttribute('uv', new Float32BufferAttribute(mejor.vertices.flatMap((_, i) => [(us[i] - u0) / (u1 - u0), (vs[i] - v0) / (v1 - v0)]), 2));
  geo.setIndex(mejor.triangulos);
  geo.computeVertexNormals();
  return geo;
}

function Modelo({ modelo, lista }: { modelo: ModeloMueble; lista: Colocacion[] }) {
  const gltf = useGLTF(`/models/${archivo(modelo)}.glb`);
  const piezas = useMemo(() => prepararPiezas(gltf.scene, modelo), [gltf, modelo]);
  return (
    <>
      {piezas.map((p, i) => <Instancias key={i} pieza={p} lista={lista} />)}
    </>
  );
}

function Instancias({ pieza, lista }: { pieza: Pieza; lista: Colocacion[] }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new Matrix4();
    const q = new Quaternion();
    const eje = new Vector3(0, 1, 0);
    const uno = new Vector3(1, 1, 1);
    lista.forEach((c, i) => {
      m.compose(new Vector3(c.x, c.y, c.z), q.setFromAxisAngle(eje, c.rotY), uno);
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [lista]);
  return (
    <instancedMesh
      ref={ref}
      args={[pieza.geometry, pieza.material, lista.length]}
      castShadow
      receiveShadow
      raycast={sinRaycast}
    />
  );
}

/** Repisas de las estanterías: alturas como fracción del alto y ancho útil en metros. */
const REPISAS: Partial<Record<ModeloMueble, { alturas: number[]; ancho: number }>> = {
  bookcaseOpen: { alturas: [0.045, 0.36, 0.675], ancho: 0.68 },
  bookcaseClosedWide: { alturas: [0.05, 0.37, 0.69], ancho: 1.45 },
};
const COLORES_LIBRO = ['#c0392b', '#2f6fb0', '#e0b43c', '#3db37a', '#8e6cd8', '#e07a3d', '#f4f1ea', '#2b2e33'];

/** Libros de colores en las estanterías (cajas con instancing y color por instancia). */
function Libros() {
  const ref = useRef<InstancedMesh>(null);
  const libros = useMemo(() => {
    let semilla = 3;
    const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
    const lista: { m: Matrix4; color: string }[] = [];
    for (const d of muebleDecoracion()) {
      const r = REPISAS[d.modelo];
      if (!r) continue;
      const rot = grad(d.rotY ?? 0);
      const base = new Matrix4().compose(new Vector3(d.pos[0], 0, d.pos[1]), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rot), new Vector3(1, 1, 1));
      for (const f of r.alturas) {
        let x = -r.ancho / 2;
        while (x < r.ancho / 2 - 0.08) {
          const w = 0.045 + azar() * 0.04;
          const h = 0.2 + azar() * 0.12;
          if (azar() < 0.12) { x += w * 2; continue; }
          const local = new Matrix4().compose(new Vector3(x + w / 2, CATALOGO[d.modelo].alto * f + h / 2, 0.02),
            new Quaternion(), new Vector3(w * 0.9, h, 0.3));
          lista.push({ m: base.clone().multiply(local), color: COLORES_LIBRO[Math.floor(azar() * COLORES_LIBRO.length)] });
          x += w;
        }
      }
    }
    return lista;
  }, []);
  useLayoutEffect(() => {
    const c = new Color();
    libros.forEach((l, i) => {
      ref.current!.setMatrixAt(i, l.m);
      ref.current!.setColorAt(i, c.set(l.color));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true;
  }, [libros]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, libros.length]} castShadow raycast={sinRaycast}>
      <boxGeometry />
      <meshStandardMaterial roughness={0.7} />
    </instancedMesh>
  );
}

export function Furniture() {
  const porModelo = useMemo(() => {
    const grupos = new Map<ModeloMueble, Colocacion[]>();
    for (const c of colocaciones()) grupos.set(c.modelo, [...(grupos.get(c.modelo) ?? []), c]);
    return [...grupos.entries()];
  }, []);
  return (
    <group>
      {porModelo.map(([modelo, lista]) => <Modelo key={modelo} modelo={modelo} lista={lista} />)}
      <Libros />
    </group>
  );
}

(Object.keys(CATALOGO) as ModeloMueble[]).forEach((m) => useGLTF.preload(`/models/${archivo(m)}.glb`));
