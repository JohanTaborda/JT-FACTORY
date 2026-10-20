// Sala de juntas en el extremo derecho del pasillo: paredes de vidrio, mesa de 10 asientos,
// pantalla con la junta en curso y letrero. Todo construido en código. Al hacer clic se
// abre el menú para convocar coordinadores.

import { useEffect, useMemo, useState } from 'react';
import { BoxGeometry, CylinderGeometry, MeshStandardMaterial } from 'three';
import { hora } from '@jt/shared';
import { asientosJunta, muebles, rectCentro, rectTam, salaJuntas } from '@/plano';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { ICONO_JUNTA } from '@/ui/iconos';
import { esClic, formaRedonda, ParedesVidrio } from './Area';
import { Letrero } from './AreaSign';
import { crearLienzo, recortar, rectRedondo, textoAjustado } from './lienzo';

const sinRaycast = () => null;
const ALTO_MESA = 0.74;
const COLOR_SALA = '#9A7650';

const madera = new MeshStandardMaterial({ color: '#C49A6C', roughness: 0.7 });
const maderaOscura = new MeshStandardMaterial({ color: '#7A5A3A', roughness: 0.8 });
const tela = new MeshStandardMaterial({ color: '#3B3F47', roughness: 0.9 });
const metal = new MeshStandardMaterial({ color: '#2B2E33', roughness: 0.5 });
const geoAsiento = new BoxGeometry(0.5, 0.08, 0.48);
const geoRespaldo = new BoxGeometry(0.5, 0.5, 0.07);
const geoPata = new CylinderGeometry(0.03, 0.03, 0.42, 8);
const geoBase = new CylinderGeometry(0.22, 0.24, 0.04, 14);

function Silla({ x, z, rotY }: { x: number; z: number; rotY: number }) {
  return (
    <group position={[x, 0, z]} rotation-y={rotY}>
      <mesh geometry={geoAsiento} material={tela} position-y={0.46} castShadow raycast={sinRaycast} />
      <mesh geometry={geoRespaldo} material={tela} position={[0, 0.74, -0.22]} castShadow raycast={sinRaycast} />
      <mesh geometry={geoPata} material={metal} position-y={0.23} raycast={sinRaycast} />
      <mesh geometry={geoBase} material={metal} position-y={0.02} raycast={sinRaycast} />
    </group>
  );
}

function Mesa() {
  const { centro, ancho, largo } = salaJuntas.mesa;
  return (
    <group position={[centro[0], 0, centro[1]]}>
      <mesh material={madera} position-y={ALTO_MESA - 0.03} castShadow receiveShadow raycast={sinRaycast}>
        <boxGeometry args={[ancho, 0.06, largo]} />
      </mesh>
      {[-largo / 2 + 0.8, largo / 2 - 0.8].map((dz) => (
        <mesh key={dz} material={maderaOscura} position={[0, (ALTO_MESA - 0.06) / 2, dz]} castShadow raycast={sinRaycast}>
          <boxGeometry args={[ancho * 0.5, ALTO_MESA - 0.06, 0.12]} />
        </mesh>
      ))}
    </group>
  );
}

/** Pantalla de la sala: tema, participantes y hora de inicio de la junta. */
function PantallaJunta() {
  const junta = useMundo((s) => s.junta);
  const personajes = useMundo((s) => s.personajes);
  const lienzo = useMemo(() => crearLienzo(1024, 512, () => {}), []);
  const [x0, z0, x1] = salaJuntas.rect;
  const ancho = 2.6;

  useEffect(() => {
    const activa = junta && junta.estado !== 'terminada';
    lienzo.redibujar((ctx, w, h) => {
      ctx.fillStyle = '#14171c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      textoAjustado(ctx, 'Sala de juntas', 40, 80, w - 80, 700, 56);
      ctx.fillStyle = activa ? '#9be7b5' : '#9aa1ad';
      ctx.font = '600 34px Inter, sans-serif';
      ctx.fillText(activa ? `Junta en curso · desde ${hora(junta!.inicio)}` : 'Libre · haz clic para convocar', 40, 140);
      if (activa) {
        ctx.fillStyle = '#d6dae2';
        ctx.font = '500 34px Inter, sans-serif';
        ctx.fillText(recortar(ctx, junta!.tema ? `Tema: ${junta!.tema}` : 'Sin tema', w - 80), 40, 210);
        const nombres = junta!.participantes.map((id) => personajes[id]?.nombre ?? id);
        nombres.slice(0, 9).forEach((n, i) => {
          const col = i % 3, fila = Math.floor(i / 3);
          ctx.fillStyle = '#232833';
          rectRedondo(ctx, 40 + col * 320, 250 + fila * 80, 300, 62, 12);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '600 30px Inter, sans-serif';
          ctx.fillText(recortar(ctx, n, 260), 60 + col * 320, 292 + fila * 80);
        });
      }
    });
  }, [lienzo, junta, personajes]);

  // La pantalla cuelga de la pared del fondo, mirando hacia la mesa.
  const cx = (x0 + x1) / 2;
  return (
    <group position={[cx, 0, z0 + 0.35]}>
      {[-ancho / 2 + 0.12, ancho / 2 - 0.12].map((dx) => (
        <mesh key={dx} material={metal} position={[dx, 1.05, 0]} raycast={sinRaycast} castShadow>
          <boxGeometry args={[0.04, 2.1, 0.04]} />
        </mesh>
      ))}
      <mesh material={metal} position={[0, 1.55, 0]} castShadow raycast={sinRaycast}>
        <boxGeometry args={[ancho + 0.06, 1.36, 0.06]} />
      </mesh>
      <mesh position={[0, 1.55, 0.032]} raycast={sinRaycast}>
        <planeGeometry args={[ancho, 1.3]} />
        <meshBasicMaterial map={lienzo.tex} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function MeetingRoom() {
  const [cx, cz] = rectCentro(salaJuntas.rect);
  const [w, d] = rectTam(salaJuntas.rect);
  const forma = useMemo(() => formaRedonda(w - 0.6, d - 0.6, 0.5), [w, d]);
  const [hover, setHover] = useState(false);
  const activa = useMundo((s) => !!s.junta && s.junta.estado !== 'terminada');
  const n = useMundo((s) => (s.junta && s.junta.estado !== 'terminada' ? s.junta.participantes.length : 0));

  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[cx, 0.008, cz]}
        receiveShadow
        onClick={(e) => {
          if (!esClic(e)) return;
          e.stopPropagation();
          useUi.getState().enfocar({ tipo: 'sala' });
          useUi.getState().setMenuJunta(true);
        }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
      >
        <shapeGeometry args={[forma]} />
        <meshStandardMaterial color={COLOR_SALA} transparent opacity={activa ? 0.3 : hover ? 0.26 : 0.16} depthWrite={false} />
      </mesh>
      {salaJuntas.vidrio && salaJuntas.entrada && <ParedesVidrio rect={salaJuntas.rect} entrada={salaJuntas.entrada} />}
      <Mesa />
      {/* La silla queda un poco detrás del asiento, como en los puestos */}
      {asientosJunta.map((a) => <Silla key={a.id} x={a.pos[0] - Math.sin(a.rotY) * 0.12} z={a.pos[1] - Math.cos(a.rotY) * 0.12} rotY={a.rotY} />)}
      <PantallaJunta />
      <Letrero
        titulo="Sala de juntas"
        subtitulo={activa ? `Junta en curso · ${n + 1} personas` : '10 asientos · clic para convocar'}
        color={COLOR_SALA}
        path={ICONO_JUNTA}
        pos={muebles.letreroSalaJuntas}
      />
    </group>
  );
}
