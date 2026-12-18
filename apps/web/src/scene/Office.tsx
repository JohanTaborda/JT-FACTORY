// Monta la escena: cámara, luces, terraza, áreas, muebles, tableros y personajes.
import { Suspense, useEffect, useMemo } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { NeutralToneMapping, Object3D, PCFShadowMap } from 'three';
import { useShallow } from 'zustand/react/shallow';
import { CENTRO, muebles } from '@/plano';
import { useMundo } from '@/store/mundo';
import { CameraRig } from './CameraRig';
import { Terrace } from './Terrace';
import { Area, Cafeteria } from './Area';
import { CafeteriaSign } from './AreaSign';
import { Furniture } from './Furniture';
import { Pantallas } from './Pantallas';
import { Boards } from './Boards';
import { Character } from './Character';
import { VidaOficina } from './VidaOficina';
import { DEMOSTRACION } from '@/net/modo';
import { MeetingRoom } from './MeetingRoom';
import { AreaProps } from './AreaProps';
import { Bandejas } from './Bandejas';

/**
 * Las sombras de lo que no se mueve se calculan una sola vez (precalculadas), cuando ya
 * cargaron los muebles. Las figuras usan una sombra de contacto propia.
 */
function SombrasFijas() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
  }, [gl]);
  return null;
}

function Luces() {
  const objetivo = useMemo(() => {
    const o = new Object3D();
    o.position.set(...CENTRO);
    return o;
  }, []);
  return (
    <>
      <hemisphereLight args={['#fff4e0', '#b8a385', 1.35]} />
      <directionalLight
        position={[CENTRO[0] - 22, 30, CENTRO[2] + 6]}
        target={objetivo}
        intensity={2.4}
        color="#ffe3bd"
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={4}
        shadow-camera-left={-52}
        shadow-camera-right={52}
        shadow-camera-top={34}
        shadow-camera-bottom={-34}
        shadow-camera-near={1}
        shadow-camera-far={120}
      />
      <primitive object={objetivo} />
    </>
  );
}

function Personajes() {
  const ids = useMundo(useShallow((s) => Object.keys(s.personajes)));
  return <>{ids.map((id) => <Character key={id} id={id} />)}</>;
}

/** `camara`: la cámara de vigilancia del celular; solo para mirar, en vista general. */
export function Office({ camara = false }: { camara?: boolean } = {}) {
  const areas = useMundo((s) => s.areas);
  return (
    <Canvas
      dpr={camara ? [1, 3] : [1, 2]}
      shadows={{ type: PCFShadowMap }}
      gl={{ antialias: true, toneMapping: NeutralToneMapping }}
      onCreated={(estado) => {
        if (import.meta.env.DEV) Object.assign(window, { __gl: estado.gl, __r3f: estado });
        // Cámara de vigilancia: los toques mueven y acercan la cámara, pero no tocan a nadie ni abren paneles.
        if (camara) estado.setEvents({ enabled: false });
      }}
    >
      <color attach="background" args={['#a9cf7d']} />
      <CameraRig camara={camara} />
      <Luces />
      <Terrace />
      {areas.map((a) => <Area key={a.id} area={a} />)}
      <Cafeteria />
      <CafeteriaSign pos={muebles.letreroCafeteria} />
      <MeetingRoom />
      <Suspense fallback={null}>
        <Furniture />
        <Pantallas />
        <Boards />
        <AreaProps />
        <Bandejas />
        <SombrasFijas />
      </Suspense>
      <Personajes />
      {/* Café y charlas al azar: solo en el guion de la Demostración (sección "Quietud por defecto"). */}
      {DEMOSTRACION && <VidaOficina />}
    </Canvas>
  );
}
