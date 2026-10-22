// Pantallas de los puestos (sección "Pantallas de los puestos"): el monitor de un puesto se enciende
// solo cuando quien está en él teclea (estado "trabajando", que manda el servidor o el guion de la
// Demostración), con la ilustración de su área. El PC de Johan muestra la bandeja solo cuando hay
// decisiones esperando. Sin trabajo, la pantalla está apagada: oscura, con un reflejo tenue.
//
// Rendimiento: una sola textura por área, compartida por todas sus pantallas y redibujada a pocos
// cuadros por segundo; las que no tienen ninguna pantalla encendida no se dibujan. Cada pantalla es
// la cara del monitor del kit (geometriaPantalla), colocada igual que su mueble.
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CanvasTexture, DoubleSide, MeshBasicMaterial, SRGBColorSpace, type BufferGeometry } from 'three';
import type { AreaId } from '@jt/shared';
import { puestoPorId } from '@/plano';
import { useMundo } from '@/store/mundo';
import { colocaciones, geometriaPantalla, type Colocacion } from './Furniture';
import { dibujarApagada, DIBUJOS, type TemaPantalla } from './dibujosPantalla';

const CUADROS_POR_SEGUNDO = 4;
const ANCHO = 160;
const ALTO = 96;
const JOHAN = 'johan';
const sinRaycast = () => null;

interface Lienzo { ctx: CanvasRenderingContext2D; tex: CanvasTexture; material: MeshBasicMaterial }

function crearLienzo(): Lienzo {
  const canvas = document.createElement('canvas');
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return { ctx, tex, material: new MeshBasicMaterial({ map: tex, side: DoubleSide, toneMapped: false }) };
}

/** Una textura por tema (área, brief de Juan o bandeja de Johan), creada la primera vez que se enciende. */
const lienzos = new Map<TemaPantalla, Lienzo>();
const lienzoDe = (tema: TemaPantalla) => {
  if (!lienzos.has(tema)) lienzos.set(tema, crearLienzo());
  return lienzos.get(tema)!;
};

/** Material de las pantallas apagadas: uno solo, dibujado una vez. */
let apagada: MeshBasicMaterial | null = null;
function materialApagada() {
  if (apagada) return apagada;
  const { ctx, tex, material } = crearLienzo();
  dibujarApagada(ctx, ANCHO, ALTO);
  tex.needsUpdate = true;
  apagada = material;
  return material;
}

/**
 * Qué pantallas están encendidas y con qué tema, como texto estable ("puesto:tema,…") para que la
 * escena solo se actualice cuando cambia el estado, no en cada mensaje.
 */
function useEncendidas(): Map<string, TemaPantalla> {
  const clave = useMundo((s) => {
    const lista: string[] = [];
    for (const p of Object.values(s.personajes)) {
      if (!p.puestoId) continue;
      // Johan: su PC muestra la bandeja mientras haya decisiones esperando.
      if (p.id === JOHAN) {
        if (s.decisiones.some((d) => d.estado === 'pendiente')) lista.push(`${p.puestoId}:bandeja`);
        continue;
      }
      // Los demás: solo quien teclea en su puesto (tiene un paso en curso).
      if (p.estado !== 'trabajando') continue;
      const area = puestoPorId[p.puestoId]?.areaId ?? p.areaId;
      // En Gerencia teclea Juan cuando arma un brief: su pantalla muestra el documento.
      const tema: TemaPantalla = area === 'gerencia' ? 'brief' : area;
      lista.push(`${p.puestoId}:${tema}`);
    }
    return lista.sort().join(',');
  });
  return useMemo(() => new Map(clave ? clave.split(',').map((x) => x.split(':') as [string, TemaPantalla]) : []), [clave]);
}

/** Cantidad de decisiones esperando, para las tarjetas de la bandeja de Johan. */
const usePendientes = () => useMundo((s) => s.decisiones.filter((d) => d.estado === 'pendiente').length);

function Pantalla({ c, geo, material }: { c: Colocacion; geo: BufferGeometry; material: MeshBasicMaterial }) {
  return <mesh geometry={geo} material={material} position={[c.x, c.y, c.z]} rotation-y={c.rotY} raycast={sinRaycast} />;
}

export function Pantallas() {
  const monitor = useGLTF('/models/computerScreen.glb');
  const portatil = useGLTF('/models/laptop.glb');
  const geometrias = useMemo(() => ({
    computerScreen: geometriaPantalla(monitor.scene, 'computerScreen'),
    laptop: geometriaPantalla(portatil.scene, 'laptop'),
  }), [monitor, portatil]);
  const lugares = useMemo(() => colocaciones().filter((c) => c.puestoId && (c.modelo === 'computerScreen' || c.modelo === 'laptop')), []);
  const encendidas = useEncendidas();
  const pendientes = usePendientes();
  const colores = useMundo((s) => s.areas);
  const colorDe = (tema: TemaPantalla) => {
    const area: AreaId = tema === 'brief' || tema === 'bandeja' ? 'gerencia' : tema;
    return colores.find((a) => a.id === area)?.color ?? '#64748b';
  };

  // Solo se redibujan los temas que tienen alguna pantalla encendida, a pocos cuadros por segundo.
  const acumulado = useRef(1);
  const activos = useMemo(() => [...new Set(encendidas.values())], [encendidas]);
  useFrame(({ clock }, dt) => {
    acumulado.current += dt;
    if (acumulado.current < 1 / CUADROS_POR_SEGUNDO || !activos.length) return;
    acumulado.current = 0;
    for (const tema of activos) {
      const { ctx, tex } = lienzoDe(tema);
      DIBUJOS[tema]({ ctx, w: ANCHO, h: ALTO, t: clock.elapsedTime, color: colorDe(tema), cantidad: pendientes });
      tex.needsUpdate = true;
    }
  });

  return (
    <group>
      {lugares.map((c, i) => {
        const geo = geometrias[c.modelo as 'computerScreen' | 'laptop'];
        if (!geo) return null;
        const tema = encendidas.get(c.puestoId!);
        return <Pantalla key={i} c={c} geo={geo} material={tema ? lienzoDe(tema).material : materialApagada()} />;
      })}
    </group>
  );
}
