// Figura de bloques tipo juguete construida en código a partir de su `apariencia`.
// Mide unos 1,2 m. Las poses se logran rotando piezas en useFrame (sin esqueleto) y los
// ángulos se interpolan para que el paso de una pose a otra tome unos 0,3 s.

import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BoxGeometry, BufferGeometry, CylinderGeometry, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion,
  SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Apariencia } from '@jt/shared';
import { DEMOSTRACION } from '@/net/modo';

export type Postura = 'de_pie' | 'sentado' | 'caminando';
export type Gesto = 'ninguno' | 'escribiendo' | 'hablando' | 'cafe' | 'esperando';
export interface ControlPose {
  postura: Postura;
  gesto: Gesto;
  ritmo: number;
  /** Color de la carpeta que lleva en la mano (al entregar trabajo en otra área). */
  carpeta?: string | null;
}

/** Altura del cuerpo cuando está sentado (cadera sobre el asiento de la silla). */
export const ALTURA_SENTADO = 0.05;
export const ALTO_FIGURA = 1.2;

// Geometrías compartidas por todas las figuras.
const torsoGeo = (() => {
  const g = new BoxGeometry(0.4, 0.36, 0.2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.72);
  g.computeVertexNormals();
  return g;
})();
const G = {
  torso: torsoGeo,
  cadera: new BoxGeometry(0.34, 0.08, 0.19),
  pierna: new BoxGeometry(0.15, 0.44, 0.18),
  brazo: new CylinderGeometry(0.048, 0.05, 0.3, 10),
  mano: new TorusGeometry(0.04, 0.018, 6, 12, Math.PI * 1.45),
  cuello: new CylinderGeometry(0.06, 0.06, 0.05, 10),
  cabeza: new CylinderGeometry(0.13, 0.13, 0.22, 20),
  perilla: new CylinderGeometry(0.068, 0.068, 0.05, 16),
  ojo: new CylinderGeometry(0.017, 0.017, 0.01, 10),
  boca: new TorusGeometry(0.036, 0.007, 4, 12, Math.PI),
  gorro: new CylinderGeometry(0.142, 0.142, 0.1, 20),
  copa: new CylinderGeometry(0.147, 0.147, 0.11, 20),
  caja: new BoxGeometry(1, 1, 1),
  moño: new SphereGeometry(0.075, 12, 10),
  aro: new TorusGeometry(0.03, 0.006, 4, 14),
  diadema: new TorusGeometry(0.152, 0.014, 4, 18, Math.PI),
  auricular: new CylinderGeometry(0.05, 0.05, 0.045, 12),
  taza: new CylinderGeometry(0.036, 0.03, 0.075, 12),
};

const materiales = new Map<string, MeshStandardMaterial>();
export const mat = (color: string) => {
  let m = materiales.get(color);
  if (!m) {
    m = new MeshStandardMaterial({ color, roughness: 0.45, metalness: 0 });
    materiales.set(color, m);
  }
  return m;
};

const NEGRO = '#1d1f24';

// Las piezas que no se animan por separado (cara, cabello, lentes, auriculares) se funden en
// una sola geometría compartida: menos llamadas de dibujo con 36 figuras en escena.
type Pieza = [BufferGeometry, [number, number, number], ([number, number, number] | null)?, [number, number, number]?];
function fundir(piezas: Pieza[]) {
  const m = new Matrix4();
  return mergeGeometries(piezas.map(([g, pos, rot, esc]) =>
    g.clone().applyMatrix4(m.compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...(rot ?? [0, 0, 0]))), new Vector3(...(esc ?? [1, 1, 1]))))));
}

const GEO_CARA = fundir([
  [G.ojo, [-0.048, 0.13, 0.127], [Math.PI / 2, 0, 0]],
  [G.ojo, [0.048, 0.13, 0.127], [Math.PI / 2, 0, 0]],
  [G.boca, [0, 0.075, 0.126], [0, 0, Math.PI]],
]);
const GEO_LENTES = fundir([
  [G.aro, [-0.048, 0.13, 0.136]], [G.aro, [0.048, 0.13, 0.136]], [G.caja, [0, 0.135, 0.136], null, [0.04, 0.008, 0.008]],
]);
const GEO_AURICULARES = fundir([
  [G.auricular, [-0.145, 0.11, 0], [0, 0, Math.PI / 2]], [G.auricular, [0.145, 0.11, 0], [0, 0, Math.PI / 2]],
]);

const GORRO: Pieza = [G.gorro, [0, 0.2, 0]];
const NUCA: Pieza = [G.caja, [0, 0.13, -0.1], null, [0.25, 0.14, 0.07]];
const GEO_CABELLO: Partial<Record<Apariencia['cabello'], BufferGeometry>> = {
  corto: fundir([GORRO, NUCA]),
  peinado: fundir([GORRO, NUCA, [G.caja, [0.03, 0.26, 0.04], [0, 0, 0.18], [0.22, 0.06, 0.15]]]),
  largo: fundir([
    GORRO, [G.caja, [0, 0.05, -0.1], null, [0.29, 0.36, 0.09]],
    [G.caja, [0.135, 0.08, -0.02], null, [0.05, 0.26, 0.17]], [G.caja, [-0.135, 0.08, -0.02], null, [0.05, 0.26, 0.17]],
  ]),
  moño: fundir([GORRO, NUCA, [G.moño, [0, 0.29, -0.06]]]),
  gorra: fundir([
    [G.copa, [0, 0.215, 0]], [G.caja, [0, 0.175, 0.17], null, [0.23, 0.025, 0.15]], [G.perilla, [0, 0.28, 0], null, [0.3, 0.5, 0.3]],
  ]),
};

function Cabello({ a }: { a: Apariencia }) {
  const geo = GEO_CABELLO[a.cabello];
  return geo ? <mesh geometry={geo} material={mat(a.colorCabello)} /> : null;
}

export function ToyFigure({ apariencia: a, control }: { apariencia: Apariencia; control: RefObject<ControlPose> }) {
  const cuerpo = useRef<Group>(null);
  const torso = useRef<Group>(null);
  const cabeza = useRef<Group>(null);
  const brazoI = useRef<Group>(null);
  const brazoD = useRef<Group>(null);
  const piernaI = useRef<Group>(null);
  const piernaD = useRef<Group>(null);
  const taza = useRef<Mesh>(null);
  const carpeta = useRef<Mesh>(null);
  const fase = useMemo(() => Math.random() * 100, []);
  const piel = mat(a.piel);
  const pantalon = mat(a.piernas);

  // Ángulos actuales: se acercan a los de la pose objetivo en cada frame.
  const ang = useRef({ pI: 0, pD: 0, bI: 0, bD: 0, bZ: 0.06, zD: 0, cX: 0, cY: 0, y: 0 });

  useFrame(({ clock }, dt) => {
    const { postura, gesto, ritmo, carpeta: colorCarpeta } = control.current ?? { postura: 'de_pie', gesto: 'ninguno', ritmo: 1 };
    const t = clock.elapsedTime + fase;
    const o = { pI: 0, pD: 0, bI: 0, bD: 0, bZ: 0.06, zD: 0, cX: 0, cY: 0, y: 0 };
    let rebote = 0;
    let respira = 1 + Math.sin(t * 2.2) * 0.012;

    if (postura === 'caminando') {
      const s = Math.sin(t * 9 * ritmo) * 0.52; // unos 30°
      o.pI = s; o.pD = -s; o.bI = -s * 0.9; o.bD = s * 0.9;
      rebote = Math.abs(Math.sin(t * 9 * ritmo)) * 0.045;
      respira = 1;
    } else if (postura === 'sentado') {
      o.pI = o.pD = -Math.PI / 2;
      o.y = ALTURA_SENTADO;
      o.bI = o.bD = -0.45;
    } else if (DEMOSTRACION) {
      // Quieto de pie en el guion: giros ocasionales de cabeza. Con el servidor, solo respira.
      o.cY = 0.45 * Math.sin(t * 0.5) * Math.max(0, Math.sin(t * 0.21));
    }

    // Con una carpeta en la mano, el brazo izquierdo la sostiene al frente y no se balancea.
    if (colorCarpeta) o.bI = -0.75;

    if (gesto === 'escribiendo') {
      o.bI = -1.22 + Math.sin(t * 14) * 0.09;
      o.bD = -1.22 + Math.sin(t * 14 + Math.PI) * 0.09;
      o.cX = 0.14;
      o.cY = 0;
    } else if (gesto === 'hablando') {
      o.cX = 0.1 + Math.sin(t * 5.5) * 0.12;
      o.bD = (postura === 'sentado' ? -0.7 : -0.45) + Math.sin(t * 2.4) * 0.25;
    } else if (gesto === 'cafe') {
      // Brazo derecho levantado con la taza a la altura de la boca; sorbos de vez en cuando.
      const sorbo = Math.max(0, Math.sin(t * 1.1));
      o.bD = -2.0 - sorbo * 0.35;
      o.zD = -0.45;
      o.cX = -sorbo * 0.1;
    } else if (gesto === 'esperando') {
      o.bI = o.bD = -0.5;
      o.bZ = -0.1;
      o.cY = 0.3 * Math.sin(t * 0.7);
    }

    const k = 1 - Math.exp(-dt * (postura === 'caminando' ? 22 : 11));
    const c = ang.current;
    for (const key of Object.keys(c) as (keyof typeof c)[]) c[key] += (o[key] - c[key]) * k;

    piernaI.current!.rotation.x = c.pI;
    piernaD.current!.rotation.x = c.pD;
    brazoI.current!.rotation.set(c.bI, 0, -c.bZ);
    brazoD.current!.rotation.set(c.bD, 0, c.bZ + c.zD);
    taza.current!.rotation.x = -c.bD;
    cabeza.current!.rotation.set(c.cX, c.cY, 0);
    cuerpo.current!.position.y = c.y + rebote;
    torso.current!.scale.y = respira;
    taza.current!.visible = gesto === 'cafe' || a.accesorio === 'taza';
    const folder = carpeta.current!;
    folder.visible = !!colorCarpeta;
    if (colorCarpeta && folder.material !== mat(colorCarpeta)) folder.material = mat(colorCarpeta);
  });

  return (
    <group ref={cuerpo}>
      {/* Piernas con pivote en la cadera */}
      <group ref={piernaI} position={[-0.085, 0.46, 0]}>
        <mesh geometry={G.pierna} material={pantalon} position-y={-0.22} />
      </group>
      <group ref={piernaD} position={[0.085, 0.46, 0]}>
        <mesh geometry={G.pierna} material={pantalon} position-y={-0.22} />
      </group>
      <mesh geometry={G.cadera} material={pantalon} position-y={0.48} />

      <group ref={torso} position-y={0.52}>
        <mesh geometry={G.torso} material={mat(a.torso)} position-y={0.18} />
        {a.accesorio === 'corbata' && (
          <>
            <mesh geometry={G.caja} material={mat('#8b1e2d')} position={[0, 0.17, 0.103]} scale={[0.055, 0.22, 0.012]} />
            <mesh geometry={G.caja} material={mat('#6d1622')} position={[0, 0.3, 0.105]} scale={[0.065, 0.045, 0.016]} />
          </>
        )}
      </group>

      {/* Brazos con pivote en el hombro y manos en forma de C */}
      <group ref={brazoI} position={[-0.178, 0.84, 0]}>
        <mesh geometry={G.brazo} material={mat(a.torso)} position-y={-0.15} />
        <mesh geometry={G.mano} material={piel} position={[0, -0.33, 0.01]} rotation={[Math.PI / 2, 0, Math.PI * 0.3]} />
        <mesh ref={carpeta} geometry={G.caja} material={mat('#ffffff')} position={[0, -0.36, 0.08]} scale={[0.03, 0.2, 0.15]} visible={false} />
        {a.accesorio === 'libreta' && (
          <mesh geometry={G.caja} material={mat('#2f6fb0')} position={[0, -0.36, 0.06]} scale={[0.03, 0.17, 0.13]} />
        )}
      </group>
      <group ref={brazoD} position={[0.178, 0.84, 0]}>
        <mesh geometry={G.brazo} material={mat(a.torso)} position-y={-0.15} />
        <mesh geometry={G.mano} material={piel} position={[0, -0.33, 0.01]} rotation={[Math.PI / 2, 0, Math.PI * 0.3]} />
        <mesh ref={taza} geometry={G.taza} material={mat('#f4f1ea')} position={[0, -0.35, 0.06]} />
      </group>

      <mesh geometry={G.cuello} material={piel} position-y={0.895} />

      {/* Cabeza: cilindro con perilla, cara dibujada y cabello o gorro */}
      <group ref={cabeza} position-y={0.92}>
        <mesh geometry={G.cabeza} material={piel} position-y={0.11} />
        {a.cabello === 'calvo' && <mesh geometry={G.perilla} material={piel} position-y={0.245} />}
        <mesh geometry={GEO_CARA} material={mat(NEGRO)} />
        <Cabello a={a} />
        {a.accesorio === 'lentes' && <mesh geometry={GEO_LENTES} material={mat(NEGRO)} />}
        {a.accesorio === 'audifonos' && (
          <>
            <mesh geometry={G.diadema} material={mat('#2a2d33')} position-y={0.12} />
            <mesh geometry={GEO_AURICULARES} material={mat(a.torso)} />
          </>
        )}
      </group>
    </group>
  );
}
