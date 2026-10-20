// Letrero de área sobre poste: tablero claro con ícono, nombre y franja inferior del
// color del área. Es 3D y gira hacia la cámara, así se lee con cualquier zoom o giro.

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import type { Area, Punto2 } from '@jt/shared';
import { muebles } from '@/plano';
import { useMundo } from '@/store/mundo';
import { ICONO_AREA, ICONO_CAFE } from '@/ui/iconos';
import { crearLienzo, icono, rectRedondo, textoAjustado } from './lienzo';

const sinRaycast = () => null;
const ANCHO = 3.0;
const ALTO = 0.86;
const ALTURA = 2.7;

interface Props { titulo: string; subtitulo: string; color: string; path: string; pos: Punto2 }

export function Letrero({ titulo, subtitulo, color, path, pos }: Props) {
  const tablero = useRef<Group>(null);
  const lienzo = useMemo(() => crearLienzo(1024, 296, () => {}), []);

  useEffect(() => {
    lienzo.redibujar((ctx, w, h) => {
      ctx.fillStyle = '#f8f6f1';
      rectRedondo(ctx, 0, 0, w, h, 28);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.fillRect(0, h - 34, w, 34);
      ctx.fillStyle = color;
      rectRedondo(ctx, 34, 44, 168, 168, 30);
      ctx.fill();
      icono(ctx, path, 62, 72, 112, '#ffffff');
      ctx.fillStyle = '#23252b';
      ctx.textBaseline = 'alphabetic';
      textoAjustado(ctx, titulo, 232, 128, w - 262, 700, 78);
      ctx.fillStyle = '#6b6f78';
      textoAjustado(ctx, subtitulo, 234, 196, w - 262, 500, 46);
    });
  }, [lienzo, titulo, subtitulo, color, path]);

  // Gira el tablero (solo en Y) hacia la cámara.
  useFrame(({ camera }) => {
    const g = tablero.current;
    if (g) g.rotation.y = Math.atan2(camera.position.x - pos[0], camera.position.z - pos[1]);
  });

  return (
    <group position={[pos[0], 0, pos[1]]}>
      <mesh position-y={ALTURA / 2} castShadow raycast={sinRaycast}>
        <cylinderGeometry args={[0.035, 0.035, ALTURA, 8]} />
        <meshStandardMaterial color="#2b2e33" />
      </mesh>
      <mesh position-y={0.03} raycast={sinRaycast}>
        <cylinderGeometry args={[0.22, 0.25, 0.06, 16]} />
        <meshStandardMaterial color="#2b2e33" />
      </mesh>
      <group ref={tablero} position-y={ALTURA + ALTO / 2 - 0.05}>
        <mesh raycast={sinRaycast}>
          <boxGeometry args={[ANCHO + 0.06, ALTO + 0.06, 0.05]} />
          <meshStandardMaterial color="#d9d5cc" />
        </mesh>
        <mesh position-z={0.027} raycast={sinRaycast}>
          <planeGeometry args={[ANCHO, ALTO]} />
          <meshBasicMaterial map={lienzo.tex} toneMapped={false} transparent />
        </mesh>
      </group>
    </group>
  );
}

export function AreaSign({ area }: { area: Area }) {
  const coordinador = useMundo((s) => {
    const id = area.coordinadorId ?? (area.id === 'gerencia' ? 'johan' : null);
    return id ? s.personajes[id] : undefined;
  });
  const subtitulo = coordinador ? `${coordinador.nombre} · ${coordinador.rol}` : '';
  return (
    <Letrero titulo={area.nombre} subtitulo={subtitulo} color={area.color} path={ICONO_AREA[area.id]} pos={muebles.letreros[area.id]} />
  );
}

export function CafeteriaSign({ pos }: { pos: Punto2 }) {
  return <Letrero titulo="Cafetería" subtitulo="Zona común" color="#9a7650" path={ICONO_CAFE} pos={pos} />;
}
