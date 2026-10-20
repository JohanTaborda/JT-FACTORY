// Terraza: piso de madera, pasillo, borde de la losa, baranda de vidrio con postes,
// césped, setos y árboles low-poly (conos y esferas). Todo construido en código.

import { useLayoutEffect, useMemo, useRef } from 'react';
import { ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, RepeatWrapping } from 'three';
import { CENTRO, muebles, pasillo, PLANTA, rectCentro, rectTam } from '@/plano';
import { crearLienzo } from './lienzo';

const sinRaycast = () => null;
const ALTO_BARANDA = 1.05;
const LOSA = 0.35;

function texturaMadera() {
  const { tex } = crearLienzo(1024, 1024, (ctx, w, h) => {
    const alto = 64;
    let semilla = 7;
    const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
    for (let fila = 0; fila < h / alto; fila++) {
      let x = -azar() * 300;
      while (x < w) {
        const largo = 260 + azar() * 260;
        const l = 86 + azar() * 5;
        ctx.fillStyle = `hsl(36, ${30 + azar() * 8}%, ${l}%)`;
        ctx.fillRect(x, fila * alto, largo, alto);
        ctx.fillStyle = 'rgba(120, 90, 50, 0.18)';
        ctx.fillRect(x, fila * alto, 2, alto);
        x += largo;
      }
      ctx.fillStyle = 'rgba(120, 90, 50, 0.22)';
      ctx.fillRect(0, fila * alto, w, 2);
    }
  });
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(PLANTA.ancho / 4, PLANTA.fondo / 4);
  return tex;
}

function Baranda() {
  const postes = useRef<InstancedMesh>(null);
  const lados = useMemo(() => {
    const { ancho: a, fondo: f } = PLANTA;
    return [
      { desde: [0, 0], hasta: [a, 0] },
      { desde: [a, 0], hasta: [a, f] },
      { desde: [a, f], hasta: [0, f] },
      { desde: [0, f], hasta: [0, 0] },
    ] as const;
  }, []);
  const puntos = useMemo(() => lados.flatMap(({ desde, hasta }) => {
    const largo = Math.hypot(hasta[0] - desde[0], hasta[1] - desde[1]);
    const n = Math.round(largo / 2);
    return Array.from({ length: n }, (_, i) => [
      desde[0] + ((hasta[0] - desde[0]) * i) / n,
      desde[1] + ((hasta[1] - desde[1]) * i) / n,
    ]);
  }), [lados]);

  useLayoutEffect(() => {
    const m = new Matrix4();
    puntos.forEach(([x, z], i) => postes.current!.setMatrixAt(i, m.makeTranslation(x, ALTO_BARANDA / 2, z)));
    postes.current!.instanceMatrix.needsUpdate = true;
  }, [puntos]);

  return (
    <group>
      <instancedMesh ref={postes} args={[undefined, undefined, puntos.length]} castShadow raycast={sinRaycast}>
        <cylinderGeometry args={[0.045, 0.045, ALTO_BARANDA, 8]} />
        <meshStandardMaterial color="#2b2e33" roughness={0.6} />
      </instancedMesh>
      {lados.map(({ desde, hasta }, i) => {
        const cx = (desde[0] + hasta[0]) / 2;
        const cz = (desde[1] + hasta[1]) / 2;
        const largo = Math.hypot(hasta[0] - desde[0], hasta[1] - desde[1]);
        const rot = desde[1] === hasta[1] ? 0 : Math.PI / 2;
        return (
          <group key={i} position={[cx, 0, cz]} rotation-y={rot}>
            <mesh position-y={ALTO_BARANDA} raycast={sinRaycast} castShadow>
              <boxGeometry args={[largo + 0.1, 0.05, 0.07]} />
              <meshStandardMaterial color="#2b2e33" />
            </mesh>
            <mesh position-y={ALTO_BARANDA / 2 + 0.03} raycast={sinRaycast}>
              <boxGeometry args={[largo, ALTO_BARANDA - 0.1, 0.02]} />
              <meshStandardMaterial color="#cfe7ef" transparent opacity={0.22} depthWrite={false} roughness={0.1} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

const geoTronco = new CylinderGeometry(0.12, 0.16, 1, 6);
const geoCono = new ConeGeometry(1, 2, 7);
const geoEsfera = new IcosahedronGeometry(1, 1);
const VERDES = ['#4f8f3a', '#5d9c44', '#477f35'];
const COPAS = ['#86b64f', '#98c45e', '#d8964a', '#7aad47'];

function Arboles() {
  return (
    <group>
      {muebles.arboles.map((a, i) => (
        <group key={i} position={[a.pos[0], -LOSA, a.pos[1]]} scale={a.escala}>
          <mesh geometry={geoTronco} position-y={0.5} castShadow raycast={sinRaycast}>
            <meshStandardMaterial color="#8a6141" flatShading />
          </mesh>
          {a.tipo === 'cono' ? (
            <>
              <mesh geometry={geoCono} position-y={1.8} scale={[1.05, 1, 1.05]} castShadow raycast={sinRaycast}>
                <meshStandardMaterial color={VERDES[i % 3]} flatShading />
              </mesh>
              <mesh geometry={geoCono} position-y={2.9} scale={[0.75, 0.8, 0.75]} castShadow raycast={sinRaycast}>
                <meshStandardMaterial color={VERDES[(i + 1) % 3]} flatShading />
              </mesh>
            </>
          ) : (
            <mesh geometry={geoEsfera} position-y={2.0} scale={[1.25, 1.15, 1.25]} castShadow raycast={sinRaycast}>
              <meshStandardMaterial color={COPAS[i % COPAS.length]} flatShading />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function Setos() {
  const { ancho: a, fondo: f } = PLANTA;
  const setos: [number, number, number, number][] = [
    [a * 0.25, f + 3.2, 9, 0.9], [a * 0.7, f + 3.2, 11, 0.9], [a + 3.2, f * 0.45, 0.9, 8],
  ];
  return (
    <group>
      {setos.map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, -LOSA + 0.35, z]} castShadow raycast={sinRaycast}>
          <boxGeometry args={[w, 0.7, d]} />
          <meshStandardMaterial color="#4c8a3c" flatShading />
        </mesh>
      ))}
      {/* Camino de piedra que llega a la terraza */}
      <mesh rotation-x={-Math.PI / 2} position={[a * 0.5, -LOSA + 0.01, f + 6]} raycast={sinRaycast} receiveShadow>
        <planeGeometry args={[a + 14, 2.2]} />
        <meshStandardMaterial color="#d9d3c4" />
      </mesh>
    </group>
  );
}

export function Terrace() {
  const madera = useMemo(texturaMadera, []);
  const [px, pz] = rectCentro(pasillo.rect);
  const [pw, pd] = rectTam(pasillo.rect);
  return (
    <group>
      {/* Césped */}
      <mesh rotation-x={-Math.PI / 2} position={[CENTRO[0], -LOSA, CENTRO[2]]} receiveShadow raycast={sinRaycast}>
        <planeGeometry args={[220, 220]} />
        <meshStandardMaterial color="#a9cf7d" />
      </mesh>
      {/* Losa de la terraza */}
      <mesh position={[CENTRO[0], -LOSA / 2 - 0.002, CENTRO[2]]} receiveShadow raycast={sinRaycast}>
        <boxGeometry args={[PLANTA.ancho + 0.3, LOSA, PLANTA.fondo + 0.3]} />
        <meshStandardMaterial color="#c9b391" />
      </mesh>
      {/* Piso de madera */}
      <mesh rotation-x={-Math.PI / 2} position={CENTRO} receiveShadow raycast={sinRaycast}>
        <planeGeometry args={[PLANTA.ancho, PLANTA.fondo]} />
        <meshStandardMaterial map={madera} roughness={0.85} />
      </mesh>
      {/* Pasillo central, un poco más claro */}
      <mesh rotation-x={-Math.PI / 2} position={[px, 0.004, pz]} receiveShadow raycast={sinRaycast}>
        <planeGeometry args={[pw, pd]} />
        <meshStandardMaterial color="#efe9df" roughness={0.9} />
      </mesh>
      <Baranda />
      <Arboles />
      <Setos />
    </group>
  );
}
