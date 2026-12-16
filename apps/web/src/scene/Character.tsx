// Personaje en la escena: decide a dónde ir según su estado (store) y camina por la ruta
// de puntos de paso. La posición se actualiza en useFrame con referencias, sin pasar por
// el estado de React en cada frame.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { CircleGeometry, Group, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import type { Punto2 } from '@jt/shared';
import { asientoDe, puestoPorId, puntoEntrega } from '@/plano';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { posiciones, useVisual } from '@/store/visual';
import { ICONO_BLOQUEO, ICONO_ESPERA } from '@/ui/iconos';
import { Icono } from '@/ui/Icono';
import { ChipModelo } from '@/ui/ChipModelo';
import { esClic } from './Area';
import { ponerseAlDia } from './alDia';
import { puntoAdentro, ruta, zonaDe } from './pathfinding';
import { ToyFigure, type ControlPose, type Gesto } from './ToyFigure';
import { zoomInfo } from './CameraRig';
import { capaEtiquetas } from './capas';

const VELOCIDAD = 1.35;       // m/s
const VELOCIDAD_JUNTA = 2.5;  // caminan más rápido para que la junta empiece pronto
const PAUSA_ENTREGA = 2.5;    // segundos dejando la carpeta en la bandeja del área destino
const sombraGeo = new CircleGeometry(0.34, 20);
const sombraMat = new MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false });
const anilloGeo = new RingGeometry(0.42, 0.52, 32);

interface Objetivo {
  clave: string;
  pos: Punto2;
  rotY: number | null;
  postura: 'sentado' | 'de_pie';
  gesto: Gesto;
  rapido?: boolean;
  /** Segundos de espera al llegar antes de llamar a alLlegar (una entrega). */
  pausa?: number;
  alEntregar?: () => void;
  alLlegar?: () => void;
}

const mirarHacia = (desde: Punto2, hacia: Punto2) => Math.atan2(hacia[0] - desde[0], hacia[1] - desde[1]);

function anguloCorto(a: number, b: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function Character({ id }: { id: string }) {
  const p = useMundo((s) => s.personajes[id]);
  const color = useMundo((s) => s.areas.find((a) => a.id === s.personajes[id]?.areaId)?.color ?? '#999');
  const excursion = useVisual((s) => s.excursiones[id]);
  const conversandoCon = useVisual((s) => Object.values(s.excursiones).some((e) => e.tipo === 'charla' && e.conId === id));
  const seleccionado = useUi((s) => s.personajeId === id);
  const areaSeleccionada = useUi((s) => s.areaId);
  const escribiendo = useUi((s) => !!s.escribiendo[id]);
  const seleccionarPersonaje = useUi((s) => s.seleccionarPersonaje);
  const llegar = useMundo((s) => s.llegar);
  const terminarEntrega = useMundo((s) => s.terminarEntrega);
  const junta = useMundo((s) => s.junta);
  const enJunta = !!junta && junta.estado !== 'terminada' && (id === 'johan' || junta.participantes.includes(id));
  const volviendoDeJunta = useMundo((s) => s.junta?.estado === 'terminada' && (id === 'johan' || s.junta.participantes.includes(id)));
  const [hover, setHover] = useState(false);

  const grupo = useRef<Group>(null);
  const etiqueta = useRef<HTMLDivElement>(null);
  const pastilla = useRef<HTMLDivElement>(null);
  /** La pastilla del nombre se muestra solo por el área elegida (no por hover ni selección). */
  const soloPorArea = useRef(false);
  const control = useRef<ControlPose>({ postura: 'sentado', gesto: 'escribiendo', ritmo: 1 });
  const desvio = useMemo(() => (Math.random() - 0.5) * 0.7, []);

  // A dónde debe estar según el estado. Cambia solo cuando cambia el estado.
  const objetivo: Objetivo = useMemo(() => {
    if (!p) return { clave: 'nada', pos: [0, 0], rotY: null, postura: 'de_pie', gesto: 'ninguno' };
    if (p.estado === 'en_junta' && junta && enJunta) {
      const asiento = asientoDe(junta.participantes, id);
      if (asiento) {
        return {
          clave: `j-${junta.id}-${asiento.id}`, pos: asiento.pos, rotY: asiento.rotY, postura: 'sentado',
          gesto: escribiendo ? 'hablando' : 'ninguno', rapido: true,
          alLlegar: () => useVisual.getState().marcarEnSala(id, true),
        };
      }
    }
    if ((p.estado === 'en_transito' || p.estado === 'entregando') && p.destinoAreaId) {
      // Vuelve a su propio puesto: se sienta y sigue trabajando.
      if (p.destinoAreaId === p.areaId) {
        const puesto = p.puestoId ? puestoPorId[p.puestoId] : undefined;
        if (puesto) return { clave: 'v-' + puesto.id, pos: puesto.pos, rotY: puesto.rotY, postura: 'sentado', gesto: 'escribiendo', alLlegar: () => llegar(id) };
        return { clave: 'v-' + p.areaId, pos: puntoAdentro(p.areaId), rotY: null, postura: 'de_pie', gesto: 'ninguno', alLlegar: () => llegar(id) };
      }
      // Lleva trabajo a otra área: va a su punto de entrega, deja la carpeta en la bandeja y vuelve.
      const destino = p.destinoAreaId;
      const { bandeja, lugar } = puntoEntrega(destino);
      return {
        clave: 'e-' + destino, pos: lugar, rotY: mirarHacia(lugar, bandeja), postura: 'de_pie', gesto: 'escribiendo',
        pausa: PAUSA_ENTREGA,
        alEntregar: () => { llegar(id); useVisual.getState().dejarCarpeta(destino, color); },
        alLlegar: () => terminarEntrega(id),
      };
    }
    if (excursion && (p.estado === 'inactivo' || excursion.forzada)) {
      return {
        clave: `x-${excursion.tipo}-${excursion.lugar.join(',')}`, pos: excursion.lugar, rotY: mirarHacia(excursion.lugar, excursion.mira),
        postura: 'de_pie', gesto: excursion.tipo === 'cafe' ? 'cafe' : 'hablando',
      };
    }
    if (p.puestoId && puestoPorId[p.puestoId]) {
      const puesto = puestoPorId[p.puestoId];
      // Hablar también es un evento real: anima solo mientras responde (chat o junta), sin levantarse.
      const gesto: Gesto = escribiendo || conversandoCon ? 'hablando' : p.estado === 'trabajando' ? 'escribiendo' : 'ninguno';
      return { clave: `p-${puesto.id}`, pos: puesto.pos, rotY: puesto.rotY, postura: 'sentado', gesto, rapido: volviendoDeJunta };
    }
    return { clave: 'quieto', pos: [posiciones.get(id)?.x ?? 0, posiciones.get(id)?.z ?? 0], rotY: null, postura: 'de_pie', gesto: 'ninguno' };
  }, [p, excursion, color, id, llegar, terminarEntrega, escribiendo, conversandoCon, junta, enJunta, volviendoDeJunta]);

  // Al dejar la junta ya no cuenta como sentado en la sala.
  useEffect(() => {
    if (p?.estado !== 'en_junta') useVisual.getState().marcarEnSala(id, false);
  }, [p?.estado, id]);

  const obj = useRef(objetivo);
  obj.current = objetivo;

  // Estado de movimiento (fuera de React).
  const mov = useRef<{ pos: Vector3; yaw: number; ruta: Punto2[]; i: number; clave: string; llego: boolean; pausaHasta: number } | null>(null);
  if (!mov.current) {
    mov.current = {
      pos: new Vector3(objetivo.pos[0], 0, objetivo.pos[1]), yaw: objetivo.rotY ?? 0,
      ruta: [], i: 0, clave: objetivo.clave, llego: true, pausaHasta: 0,
    };
    posiciones.set(id, mov.current.pos);
  }

  useFrame(({ camera, clock }, dt) => {
    const m = mov.current!;
    const o = obj.current;
    const c = control.current;
    if (o.clave !== m.clave) {
      m.ruta = ruta([m.pos.x, m.pos.z], o.pos, desvio);
      m.i = 0;
      m.clave = o.clave;
      m.llego = false;
      m.pausaHasta = 0;
      // Si ya está en el lugar (por ejemplo, volvió a su puesto y ahora solo se sienta), no camina.
      if (Math.hypot(o.pos[0] - m.pos.x, o.pos[1] - m.pos.z) < 0.05) {
        m.ruta = [];
        m.llego = true;
      }
    }
    let yawObjetivo = m.yaw;
    // Volvió a la pestaña tras un rato: la caminata pendiente termina ya, sin recorrer la ruta.
    const alDia = ponerseAlDia();
    if (!m.llego && alDia && m.i < m.ruta.length) {
      const [fx, fz] = m.ruta[m.ruta.length - 1];
      m.pos.set(fx, 0, fz);
      m.i = m.ruta.length;
    }
    if (!m.llego) {
      let paso = (o.rapido ? VELOCIDAD_JUNTA : VELOCIDAD) * Math.min(dt, 0.1);
      while (paso > 0 && m.i < m.ruta.length) {
        const [tx, tz] = m.ruta[m.i];
        const dx = tx - m.pos.x, dz = tz - m.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001) yawObjetivo = Math.atan2(dx, dz);
        if (d <= paso) { m.pos.set(tx, 0, tz); paso -= d; m.i++; } else { m.pos.x += (dx / d) * paso; m.pos.z += (dz / d) * paso; paso = 0; }
      }
      c.postura = 'caminando';
      c.gesto = 'ninguno';
      c.ritmo = o.rapido ? 1.5 : 1;
      if (m.i >= m.ruta.length) {
        m.llego = true;
        if (o.pausa) { m.pausaHasta = clock.elapsedTime + o.pausa; o.alEntregar?.(); } else o.alLlegar?.();
      }
    }
    // Terminó la entrega: vuelve a su puesto.
    if (m.llego && m.pausaHasta && (alDia || clock.elapsedTime >= m.pausaHasta)) {
      m.pausaHasta = 0;
      o.alLlegar?.();
    }
    c.carpeta = o.clave.startsWith('e-') && !m.llego ? color : null;
    if (m.llego) {
      c.postura = o.postura;
      c.gesto = o.gesto;
      c.ritmo = 1;
      if (o.rotY !== null) yawObjetivo = o.rotY;
    }
    if (alDia && m.llego) m.yaw = yawObjetivo;
    else m.yaw += anguloCorto(m.yaw, yawObjetivo) * (1 - Math.exp(-dt * 10));
    const g = grupo.current!;
    g.position.copy(m.pos);
    g.rotation.y = m.yaw;

    // Las etiquetas se ocultan al alejar mucho el zoom.
    if (etiqueta.current) etiqueta.current.style.opacity = camera.zoom > zoomInfo.general * 0.82 ? '1' : '0';
    // El coordinador solo muestra su nombre mientras está dentro de su área.
    if (pastilla.current && p) {
      const fuera = soloPorArea.current && zonaDe([m.pos.x, m.pos.z]) !== p.areaId;
      pastilla.current.style.display = fuera ? 'none' : '';
    }
  });

  if (!p) return null;
  // El nombre solo aparece al elegir el área del coordinador (en Gerencia, Johan y Juan),
  // al seleccionar a la persona o al pasar el mouse; así la vista general queda limpia.
  // Al elegir un área aparece la etiqueta de su coordinador (en Gerencia, Johan y Juan), solo
  // si está en el área: no en una junta ni caminando fuera. Especialistas y empleados muestran
  // su nombre al pasar el mouse.
  const conEtiqueta = (p.tipo === 'coordinador' || p.tipo === 'gerente' || p.tipo === 'asistente')
    && areaSeleccionada === p.areaId && p.estado !== 'en_junta' && p.estado !== 'en_transito';
  soloPorArea.current = conEtiqueta && !hover && !seleccionado;
  const burbuja = escribiendo ? 'escribiendo' : p.estado === 'bloqueado' ? 'bloqueado' : p.estado === 'esperando' ? 'esperando' : null;

  return (
    <group ref={grupo}>
      <group
        onClick={(e) => { if (!esClic(e)) return; e.stopPropagation(); seleccionarPersonaje(id); }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); useUi.getState().setHover(id); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { setHover(false); useUi.getState().setHover(null); document.body.style.cursor = ''; }}
      >
        <ToyFigure apariencia={p.apariencia} control={control} />
      </group>
      <mesh geometry={sombraGeo} material={sombraMat} rotation-x={-Math.PI / 2} position-y={0.012} raycast={() => null} />
      {seleccionado && (
        <mesh geometry={anilloGeo} rotation-x={-Math.PI / 2} position-y={0.014} raycast={() => null}>
          <meshBasicMaterial color={color} transparent opacity={0.9} />
        </mesh>
      )}
      {(conEtiqueta || hover || burbuja || seleccionado) && (
        <Html portal={capaEtiquetas} position={[0, 1.62, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <div ref={etiqueta} className="flex flex-col items-center gap-1 transition-opacity duration-300">
            {burbuja && <Burbuja tipo={burbuja} />}
            {(conEtiqueta || hover || seleccionado) && (
              <div ref={pastilla} className="flex items-center gap-1 whitespace-nowrap rounded-full bg-white/95 py-0.5 pl-2 pr-1 text-[11px] font-semibold text-neutral-800 shadow-md ring-1 ring-black/10">
                <span className="size-1.5 rounded-full" style={{ background: color }} />
                {p.nombre}
                <ChipModelo personaje={p} />
              </div>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}

function Burbuja({ tipo }: { tipo: 'escribiendo' | 'bloqueado' | 'esperando' }) {
  // Su trabajo está detenido esperando una decisión de Johan.
  if (tipo === 'esperando') {
    return (
      <div title="Espera a Johan" className="grid size-5 place-items-center rounded-full bg-neutral-900/90 text-red-300 shadow-md">
        <Icono path={ICONO_ESPERA} className="size-3" />
      </div>
    );
  }
  if (tipo === 'escribiendo') {
    return (
      <div className="flex gap-1 rounded-full bg-white px-2.5 py-1.5 shadow-md ring-1 ring-black/10">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 animate-bounce rounded-full bg-neutral-500" style={{ animationDelay: `${i * 0.15}s` }} />
        ))}
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1 whitespace-nowrap rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white shadow-md">
      <Icono path={ICONO_BLOQUEO} className="size-3" />
      Bloqueado
    </div>
  );
}

