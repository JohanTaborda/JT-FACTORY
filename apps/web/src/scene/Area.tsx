// Zona clicable de cada área: tapete del color del área, paredes de vidrio si el layout
// lo pide y su letrero sobre poste.

import { useMemo, useState } from 'react';
import { Shape } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Area as AreaT, Punto2, Rect } from '@jt/shared';
import { areasLayout, cafeteria, PLANTA, rectCentro, rectTam } from '@/plano';
import { useUi } from '@/store/ui';
import { AreaSign } from './AreaSign';

const sinRaycast = () => null;
const MARGEN = 0.3;

export function formaRedonda(w: number, h: number, r: number) {
  const s = new Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Un clic que no fue un arrastre de la cámara. */
export const esClic = (e: ThreeEvent<MouseEvent>) => e.delta < 6;

export function ParedesVidrio({ rect, entrada }: { rect: Rect; entrada: Punto2 }) {
  const [x0, z0, x1, z1] = rect;
  const ALTO = 2.3;
  const PUERTA = 1.7;
  // Solo los lados interiores (los exteriores ya tienen baranda).
  const lados: [number, number, number, number][] = [];
  if (z1 < PLANTA.fondo) lados.push([x0, z1, x1, z1]);
  if (z0 > 0) lados.push([x0, z0, x1, z0]);
  if (x0 > 0) lados.push([x0, z0, x0, z1]);
  if (x1 < PLANTA.ancho) lados.push([x1, z0, x1, z1]);

  // Parte cada lado en tramos dejando el hueco de la puerta.
  const tramos = lados.flatMap(([ax, az, bx, bz]) => {
    const horizontal = az === bz;
    const [desde, hasta] = horizontal ? [ax, bx] : [az, bz];
    const fijo = horizontal ? az : ax;
    const puerta = horizontal && Math.abs(entrada[1] - az) < 0.01 ? entrada[0]
      : !horizontal && Math.abs(entrada[0] - ax) < 0.01 ? entrada[1] : null;
    const cortes = puerta === null ? [[desde, hasta]] : [[desde, puerta - PUERTA / 2], [puerta + PUERTA / 2, hasta]];
    return cortes.filter(([a, b]) => b - a > 0.1).map(([a, b]) => ({ horizontal, fijo, a, b }));
  });

  return (
    <group>
      {tramos.map((t, i) => {
        const largo = t.b - t.a;
        const medio = (t.a + t.b) / 2;
        const pos: [number, number, number] = t.horizontal ? [medio, 0, t.fijo] : [t.fijo, 0, medio];
        return (
          <group key={i} position={pos} rotation-y={t.horizontal ? 0 : Math.PI / 2}>
            <mesh position-y={ALTO / 2} raycast={sinRaycast}>
              <boxGeometry args={[largo, ALTO, 0.03]} />
              <meshStandardMaterial color="#d6ecf3" transparent opacity={0.2} depthWrite={false} roughness={0.05} />
            </mesh>
            <mesh position-y={ALTO} raycast={sinRaycast} castShadow>
              <boxGeometry args={[largo, 0.06, 0.08]} />
              <meshStandardMaterial color="#2b2e33" />
            </mesh>
            {[-largo / 2, largo / 2].map((x) => (
              <mesh key={x} position={[x, ALTO / 2, 0]} raycast={sinRaycast} castShadow>
                <boxGeometry args={[0.07, ALTO, 0.08]} />
                <meshStandardMaterial color="#2b2e33" />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

export function Area({ area }: { area: AreaT }) {
  const l = areasLayout[area.id];
  const [cx, cz] = rectCentro(l.rect);
  const [w, d] = rectTam(l.rect);
  const forma = useMemo(() => formaRedonda(w - MARGEN * 2, d - MARGEN * 2, 0.5), [w, d]);
  const [hover, setHover] = useState(false);
  const seleccionada = useUi((s) => s.areaId === area.id);
  const seleccionarArea = useUi((s) => s.seleccionarArea);

  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[cx, 0.008, cz]}
        receiveShadow
        onClick={(e) => {
          if (!esClic(e)) return;
          e.stopPropagation();
          seleccionarArea(area.id, area.coordinadorId ?? (area.id === 'gerencia' ? 'juan' : null));
        }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
      >
        <shapeGeometry args={[forma]} />
        <meshStandardMaterial color={area.color} transparent opacity={seleccionada ? 0.34 : hover ? 0.26 : 0.16} depthWrite={false} />
      </mesh>
      {l.vidrio && <ParedesVidrio rect={l.rect} entrada={l.entrada} />}
      <AreaSign area={area} />
    </group>
  );
}

/** Cafetería: zona común con tapete neutro y letrero propio. */
export function Cafeteria() {
  const [cx, cz] = rectCentro(cafeteria.rect);
  const [w, d] = rectTam(cafeteria.rect);
  const forma = useMemo(() => formaRedonda(w - MARGEN * 2, d - MARGEN * 2, 0.5), [w, d]);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[cx, 0.008, cz]} receiveShadow raycast={sinRaycast}>
      <shapeGeometry args={[forma]} />
      <meshStandardMaterial color="#b98c5a" transparent opacity={0.16} depthWrite={false} />
    </mesh>
  );
}
