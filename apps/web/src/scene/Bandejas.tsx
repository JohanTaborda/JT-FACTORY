// Bandeja de entrega de cada área, en su punto `entrega` de layout.json: una mesita junto a la
// entrada donde se deja el trabajo que llega de otras áreas. Las carpetas toman el color del
// área que las trajo y el área las recoge al rato (solo visual).

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial } from 'three';
import type { AreaId } from '@jt/shared';
import { layout } from '@/plano';
import { useMundo } from '@/store/mundo';
import { useVisual } from '@/store/visual';
import { mat } from './ToyFigure';

const sinRaycast = () => null;
const ALTO = 0.82;
const caja = new BoxGeometry(1, 1, 1);
const poste = new CylinderGeometry(0.03, 0.03, ALTO, 10);
const base = new CylinderGeometry(0.16, 0.18, 0.03, 16);
const metal = new MeshStandardMaterial({ color: '#2b2e33', roughness: 0.5 });
const bandejaMat = new MeshStandardMaterial({ color: '#e7e2d8', roughness: 0.7 });

function Bandeja({ areaId, pos }: { areaId: AreaId; pos: [number, number] }) {
  const color = useMundo((s) => s.areas.find((a) => a.id === areaId)?.color ?? '#999');
  const carpetas = useVisual((s) => s.bandejas[areaId]);
  return (
    <group position={[pos[0], 0, pos[1]]}>
      <mesh geometry={base} material={metal} position-y={0.015} castShadow raycast={sinRaycast} />
      <mesh geometry={poste} material={metal} position-y={ALTO / 2} castShadow raycast={sinRaycast} />
      {/* Bandeja con borde del color del área */}
      <mesh geometry={caja} material={bandejaMat} position-y={ALTO + 0.01} scale={[0.42, 0.02, 0.32]} castShadow raycast={sinRaycast} />
      {[-1, 1].map((l) => (
        <mesh key={'x' + l} geometry={caja} material={mat(color)} position={[l * 0.2, ALTO + 0.04, 0]} scale={[0.02, 0.05, 0.32]} raycast={sinRaycast} />
      ))}
      {[-1, 1].map((l) => (
        <mesh key={'z' + l} geometry={caja} material={mat(color)} position={[0, ALTO + 0.04, l * 0.15]} scale={[0.42, 0.05, 0.02]} raycast={sinRaycast} />
      ))}
      {(carpetas ?? []).map((c, i) => (
        <mesh key={c.id} geometry={caja} material={mat(c.color)} position={[(i - 1) * 0.02, ALTO + 0.035 + i * 0.018, (i % 2) * 0.02 - 0.01]}
          rotation-y={(i - 1) * 0.12} scale={[0.3, 0.014, 0.22]} raycast={sinRaycast} />
      ))}
    </group>
  );
}

export function Bandejas() {
  // Cada tanto la gente del área recoge las carpetas que llevan un rato en la bandeja.
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    if (t.current < 2) return;
    t.current = 0;
    useVisual.getState().recogerCarpetas(performance.now());
  });
  return (
    <group>
      {layout.areas.map((a) => <Bandeja key={a.id} areaId={a.id} pos={a.entrega} />)}
    </group>
  );
}
