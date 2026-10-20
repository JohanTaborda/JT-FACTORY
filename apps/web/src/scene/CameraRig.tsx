// Cámara ortográfica isométrica: girada 45° en horizontal e inclinada unos 35°.
// Zoom y desplazamiento con límites; sin rotación libre (solo giros de 90° con botones).

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls, CameraControlsImpl, OrthographicCamera } from '@react-three/drei';
import { Box3, Vector3, type OrthographicCamera as OrthoCam } from 'three';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { posiciones } from '@/store/visual';
import { areasLayout, CENTRO, LIMITES, PLANTA, rectCentro, salaJuntas } from '@/plano';

const { ACTION } = CameraControlsImpl;

/** Distancia de la cámara al objetivo en cada eje (vector 1,1,1 → 35,26° de inclinación). */
const D = 50;
const ZOOM_MAX = 120;
const ZOOM_AREA = 2.8;       // multiplicador sobre el zoom general al enfocar un área
const ZOOM_PERSONAJE = 4.4;
const CONTEMPLAR_CADA = 7;   // segundos por área en modo Contemplar

/** Zoom de la vista general; las etiquetas se ocultan al alejarse más allá de él. */
export const zoomInfo = { general: 30 };

/** Giro de 90° pedido desde la interfaz. */
export const girarCamara = { pedir: (_sentido: 1 | -1) => {} };

export function CameraRig() {
  const ref = useRef<CameraControls>(null);
  // Los controles se crean cuando la cámara ortográfica ya existe, para no atarlos a la cámara por defecto.
  const [cam, setCam] = useState<OrthoCam | null>(null);
  const size = useThree((s) => s.size);
  // Zoom que muestra toda la terraza en el espacio libre entre las columnas de paneles
  // (unos 680 px) y bajo la barra superior. Con la cámara a 45°, la planta proyectada mide
  // (ancho + fondo) / √2 de ancho y (ancho + fondo) / √6 de alto, más un margen.
  const zoomGeneral = useMemo(() => {
    const w = (PLANTA.ancho + PLANTA.fondo) / Math.SQRT2 + 3;
    const h = (PLANTA.ancho + PLANTA.fondo) / Math.sqrt(6) + 4;
    return Math.max(6, Math.min((size.width - 680) / w, (size.height - 110) / h));
  }, [size.width, size.height]);
  const focoVersion = useUi((s) => s.focoVersion);
  const contemplar = useUi((s) => s.contemplar);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.setBoundary(new Box3(new Vector3(LIMITES.x0, -1, LIMITES.z0), new Vector3(LIMITES.x1, 4, LIMITES.z1)));
    c.boundaryFriction = 0.2;
    c.setLookAt(CENTRO[0] + D, D, CENTRO[2] + D, CENTRO[0], 0, CENTRO[2], false);
    c.zoomTo(zoomGeneral, false);
    girarCamara.pedir = (sentido) => void c.rotate((sentido * Math.PI) / 2, 0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam]);

  useEffect(() => {
    const c = ref.current;
    zoomInfo.general = zoomGeneral;
    if (c) c.minZoom = zoomGeneral * 0.7;
  }, [zoomGeneral]);

  // Enfoque: vista general, un área o un personaje.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const { foco } = useUi.getState();
    c.smoothTime = 0.45;
    if (foco.tipo === 'general') {
      void c.moveTo(CENTRO[0], 0, CENTRO[2], true);
      void c.zoomTo(zoomGeneral, true);
    } else if (foco.tipo === 'area') {
      const [x, z] = rectCentro(areasLayout[foco.areaId].rect);
      void c.moveTo(x, 0, z, true);
      void c.zoomTo(zoomGeneral * ZOOM_AREA, true);
    } else if (foco.tipo === 'sala') {
      const [x, z] = rectCentro(salaJuntas.rect);
      void c.moveTo(x, 0, z, true);
      void c.zoomTo(zoomGeneral * 2.2, true);
    } else {
      const p = posiciones.get(foco.id);
      if (p) void c.moveTo(p.x, 0, p.z, true);
      void c.zoomTo(zoomGeneral * ZOOM_PERSONAJE, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoVersion]);

  // Modo Contemplar: recorre despacio las áreas con actividad reciente.
  const reloj = useRef({ t: CONTEMPLAR_CADA, i: 0 });
  useFrame((_, dt) => {
    const c = ref.current;
    if (!c || !contemplar) return;
    reloj.current.t += dt;
    if (reloj.current.t < CONTEMPLAR_CADA) return;
    reloj.current.t = 0;
    const { actividad, personajes } = useMundo.getState();
    const conMovimiento = Object.values(personajes).filter((p) => p.estado === 'en_transito').map((p) => p.destinoAreaId!);
    const recientes = actividad.slice(0, 6).map((a) => a.areaId);
    const candidatas = [...new Set([...conMovimiento, ...recientes])];
    const areaId = candidatas[reloj.current.i++ % Math.max(1, candidatas.length)] ?? 'desarrollo';
    const [x, z] = rectCentro(areasLayout[areaId].rect);
    c.smoothTime = 2.2;
    void c.moveTo(x, 0, z, true);
    void c.zoomTo(zoomGeneral * 2.4, true);
  });

  useEffect(() => {
    reloj.current.t = CONTEMPLAR_CADA;
  }, [contemplar]);

  return (
    <>
      <OrthographicCamera ref={setCam} makeDefault position={[CENTRO[0] + D, D, CENTRO[2] + D]} zoom={zoomGeneral} near={0.1} far={400} />
      {cam && (
      <CameraControls
        camera={cam}
        ref={ref}
        makeDefault
        minZoom={zoomGeneral * 0.7}
        maxZoom={ZOOM_MAX}
        dollyToCursor
        mouseButtons={{ left: ACTION.TRUCK, middle: ACTION.TRUCK, right: ACTION.TRUCK, wheel: ACTION.ZOOM }}
        touches={{ one: ACTION.TOUCH_TRUCK, two: ACTION.TOUCH_ZOOM, three: ACTION.NONE }}
      />
      )}
    </>
  );
}
