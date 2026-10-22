// Objetos propios de cada área (racks con luces, cables, semáforo de build, archivadores,
// caballete…). El Furniture Kit no los trae, así que se construyen en código con formas
// simples y colores planos. Las posiciones salen de la `decoracion` de cada área en data/layout.json.

import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry, MeshStandardMaterial, SphereGeometry, TorusGeometry } from 'three';
import type { PropArea } from '@jt/shared';
import { decoracionAreas, esPropArea, grad } from '@/plano';
import { useMundo } from '@/store/mundo';
import { corridaAbierta, pasoDe } from '@/carriles';

const sinRaycast = () => null;
const caja = new BoxGeometry(1, 1, 1);
const cilindro = new CylinderGeometry(1, 1, 1, 16);
const esfera = new SphereGeometry(1, 16, 12);
const aroGong = new TorusGeometry(0.33, 0.02, 6, 24);
const mar = new IcosahedronGeometry(0.28, 1);
const tierra = new IcosahedronGeometry(0.285, 0);
const asaTaza = new TorusGeometry(0.025, 0.007, 6, 12);
const aroLupa = new TorusGeometry(0.21, 0.02, 8, 28);
const escudoGeo = new CylinderGeometry(1, 0.6, 1, 6);
const aroCandado = new TorusGeometry(0.04, 0.01, 6, 12, Math.PI);
const diademaAudifonos = new TorusGeometry(0.09, 0.012, 6, 16, Math.PI);

const mats = new Map<string, MeshStandardMaterial>();
const m = (color: string, extra: Partial<{ emissive: string; emissiveIntensity: number; metalness: number; roughness: number }> = {}) => {
  const clave = color + JSON.stringify(extra);
  let x = mats.get(clave);
  if (!x) { x = new MeshStandardMaterial({ color, roughness: 0.6, ...extra }); mats.set(clave, x); }
  return x;
};

// Luces de los racks: comparten material y parpadean juntas.
const ledVerde = new MeshStandardMaterial({ color: '#4ade80', emissive: '#22c55e', emissiveIntensity: 1.6 });
const ledAzul = new MeshStandardMaterial({ color: '#60a5fa', emissive: '#3b82f6', emissiveIntensity: 1.6 });
const ledNaranja = new MeshStandardMaterial({ color: '#fdba74', emissive: '#f97316', emissiveIntensity: 1.6 });

type V3 = [number, number, number];
/** Caja con tamaño `t` apoyada en `p` (centro). */
const B = ({ p, t, c, r }: { p: V3; t: V3; c: MeshStandardMaterial; r?: V3 }) => (
  <mesh geometry={caja} material={c} position={p} scale={t} rotation={r} castShadow receiveShadow raycast={sinRaycast} />
);
const C = ({ p, rad, alto, c, r }: { p: V3; rad: number; alto: number; c: MeshStandardMaterial; r?: V3 }) => (
  <mesh geometry={cilindro} material={c} position={p} scale={[rad, alto, rad]} rotation={r} castShadow raycast={sinRaycast} />
);

function Rack({ alto = 1.9, leds = ledVerde }: { alto?: number; leds?: MeshStandardMaterial }) {
  const filas = Math.floor((alto - 0.25) / 0.18);
  return (
    <group>
      <B p={[0, alto / 2, 0]} t={[0.6, alto, 0.8]} c={m('#22252b')} />
      {Array.from({ length: filas }, (_, i) => (
        <group key={i} position={[0, 0.2 + i * 0.18, 0.405]}>
          <B p={[0, 0, 0]} t={[0.52, 0.12, 0.02]} c={m('#3a3f47')} />
          <mesh geometry={caja} material={i % 3 === 1 ? ledAzul : leds} position={[0.18, 0, 0.015]} scale={[0.05, 0.03, 0.01]} raycast={sinRaycast} />
          <mesh geometry={caja} material={leds} position={[0.1, 0, 0.015]} scale={[0.03, 0.03, 0.01]} raycast={sinRaycast} />
        </group>
      ))}
    </group>
  );
}

const COLORES_CABLE = ['#ef4444', '#3b82f6', '#facc15', '#22c55e'];

function Prop({ tipo }: { tipo: PropArea }) {
  switch (tipo) {
    case 'rack':
      return <Rack />;
    case 'firewall':
      return (
        <group>
          <B p={[0, 0.25, 0]} t={[0.7, 0.5, 0.6]} c={m('#3b3f47')} />
          <group position-y={0.5}><Rack alto={0.7} leds={ledNaranja} /></group>
        </group>
      );
    case 'bandejaCables':
      return (
        <group>
          <B p={[0, 0.04, 0]} t={[1.6, 0.06, 0.3]} c={m('#6b7280', { metalness: 0.3 })} />
          {COLORES_CABLE.map((c, i) => (
            <C key={c} p={[0, 0.09, -0.1 + i * 0.065]} rad={0.022} alto={1.55} c={m(c)} r={[0, 0, Math.PI / 2]} />
          ))}
        </group>
      );
    case 'carrete':
      return (
        <group rotation-x={Math.PI / 2} position-y={0.22}>
          <C p={[0, -0.11, 0]} rad={0.22} alto={0.03} c={m('#8a6141')} />
          <C p={[0, 0.11, 0]} rad={0.22} alto={0.03} c={m('#8a6141')} />
          <C p={[0, 0, 0]} rad={0.15} alto={0.2} c={m('#2563eb')} />
        </group>
      );
    case 'extintor':
      return (
        <group>
          <C p={[0, 0.3, 0]} rad={0.09} alto={0.55} c={m('#dc2626')} />
          <C p={[0, 0.62, 0]} rad={0.04} alto={0.1} c={m('#1f2937')} />
          <B p={[0.07, 0.64, 0]} t={[0.12, 0.03, 0.03]} c={m('#1f2937')} />
        </group>
      );
    case 'semaforo':
      return <Semaforo />;
    case 'dispositivos':
      return (
        <group>
          <B p={[0, 0.7, 0]} t={[1.0, 0.05, 0.5]} c={m('#d6c3a0')} />
          {[-0.4, 0.4].map((x) => <B key={x} p={[x, 0.34, 0]} t={[0.05, 0.68, 0.4]} c={m('#2b2e33')} />)}
          {[-0.3, 0, 0.3].map((x, i) => (
            <group key={x} position={[x, 0.76, 0]} rotation-x={-0.5}>
              <B p={[0, 0, 0]} t={[i === 1 ? 0.22 : 0.1, 0.16, 0.012]} c={m('#111827')} />
              <B p={[0, 0, 0.008]} t={[i === 1 ? 0.19 : 0.08, 0.13, 0.004]} c={m('#38bdf8', { emissive: '#0ea5e9', emissiveIntensity: 0.6 })} />
            </group>
          ))}
        </group>
      );
    case 'caballete':
      return (
        <group>
          <B p={[-0.25, 0.75, -0.05]} t={[0.04, 1.5, 0.04]} c={m('#8a6141')} r={[0.1, 0, -0.12]} />
          <B p={[0.25, 0.75, -0.05]} t={[0.04, 1.5, 0.04]} c={m('#8a6141')} r={[0.1, 0, 0.12]} />
          <B p={[0, 0.7, -0.25]} t={[0.04, 1.4, 0.04]} c={m('#8a6141')} r={[-0.3, 0, 0]} />
          <B p={[0, 1.1, 0.02]} t={[0.7, 0.55, 0.03]} c={m('#fafaf7')} />
          <B p={[-0.12, 1.18, 0.04]} t={[0.3, 0.16, 0.01]} c={m('#3D8BE0')} />
          <B p={[0.15, 1.02, 0.04]} t={[0.22, 0.2, 0.01]} c={m('#F07167')} />
          <B p={[-0.05, 0.95, 0.04]} t={[0.4, 0.04, 0.01]} c={m('#2EC4B6')} />
        </group>
      );
    case 'muestrario':
      return (
        <group>
          <B p={[0, 0.55, 0]} t={[0.05, 1.1, 0.05]} c={m('#2b2e33')} />
          <B p={[0, 1.25, 0]} t={[0.9, 0.6, 0.04]} c={m('#f4f1ea')} />
          {['#3D8BE0', '#F07167', '#2EC4B6', '#E0B43C', '#8E6CD8', '#3DB37A', '#D85A9C', '#1f2937'].map((c, i) => (
            <B key={c} p={[-0.3 + (i % 4) * 0.2, 1.37 - Math.floor(i / 4) * 0.24, 0.025]} t={[0.15, 0.18, 0.01]} c={m(c)} />
          ))}
        </group>
      );
    case 'archivador':
      return (
        <group>
          <B p={[0, 0.65, 0]} t={[0.5, 1.3, 0.6]} c={m('#9aa1ad', { metalness: 0.2 })} />
          {[0.25, 0.65, 1.05].map((y) => (
            <group key={y}>
              <B p={[0, y, 0.302]} t={[0.44, 0.34, 0.01]} c={m('#b8bec8')} />
              <B p={[0, y + 0.08, 0.31]} t={[0.14, 0.03, 0.02]} c={m('#4b5563')} />
            </group>
          ))}
        </group>
      );
    case 'cajas':
      return (
        <group>
          <B p={[0, 0.2, 0]} t={[0.55, 0.4, 0.45]} c={m('#c8a06a')} />
          <B p={[0.05, 0.6, 0.02]} t={[0.45, 0.4, 0.4]} c={m('#b8915c')} r={[0, 0.25, 0]} />
          <B p={[0, 0.2, 0.226]} t={[0.55, 0.06, 0.005]} c={m('#e8d7b6')} />
        </group>
      );
    case 'cajaFuerte':
      return (
        <group>
          <B p={[0, 0.4, 0]} t={[0.6, 0.8, 0.6]} c={m('#374151', { metalness: 0.4 })} />
          <C p={[0.08, 0.48, 0.31]} rad={0.08} alto={0.03} c={m('#d1d5db', { metalness: 0.6 })} r={[Math.PI / 2, 0, 0]} />
          <B p={[-0.15, 0.48, 0.32]} t={[0.04, 0.2, 0.03]} c={m('#9ca3af')} />
        </group>
      );
    case 'balanza': {
      const oro = m('#d4a72c', { metalness: 0.6, roughness: 0.35 });
      return (
        <group>
          <C p={[0, 0.45, 0]} rad={0.14} alto={0.9} c={m('#f4f1ea')} />
          <C p={[0, 1.05, 0]} rad={0.02} alto={0.3} c={oro} />
          <B p={[0, 1.2, 0]} t={[0.5, 0.025, 0.025]} c={oro} />
          {[-0.24, 0.24].map((x) => (
            <group key={x}>
              <B p={[x, 1.1, 0]} t={[0.01, 0.2, 0.01]} c={oro} />
              <C p={[x, 1.0, 0]} rad={0.08} alto={0.015} c={oro} />
            </group>
          ))}
        </group>
      );
    }
    case 'gong': {
      const oro = m('#c99a2e', { metalness: 0.6, roughness: 0.3 });
      return (
        <group>
          {[-0.45, 0.45].map((x) => <B key={x} p={[x, 0.7, 0]} t={[0.06, 1.4, 0.06]} c={m('#5b3a29')} />)}
          <B p={[0, 1.4, 0]} t={[1.0, 0.07, 0.07]} c={m('#5b3a29')} />
          <mesh geometry={cilindro} material={oro} position={[0, 0.9, 0]} scale={[0.32, 0.03, 0.32]} rotation-x={Math.PI / 2} castShadow raycast={sinRaycast} />
          <mesh geometry={aroGong} material={m('#8a6a20')} position={[0, 0.9, 0.02]} raycast={sinRaycast} />
        </group>
      );
    }
    case 'trofeo': {
      const oro = m('#e0b43c', { metalness: 0.7, roughness: 0.3 });
      return (
        <group>
          <B p={[0, 0.45, 0]} t={[0.35, 0.9, 0.35]} c={m('#f4f1ea')} />
          <C p={[0, 0.95, 0]} rad={0.05} alto={0.1} c={oro} />
          <mesh geometry={esfera} material={oro} position={[0, 1.08, 0]} scale={[0.12, 0.13, 0.12]} castShadow raycast={sinRaycast} />
          <C p={[0, 0.91, 0]} rad={0.1} alto={0.03} c={oro} />
        </group>
      );
    }
    case 'globo':
      return (
        <group>
          <C p={[0, 0.02, 0]} rad={0.18} alto={0.04} c={m('#5b3a29')} />
          <C p={[0, 0.5, 0]} rad={0.025} alto={1.0} c={m('#5b3a29')} />
          <mesh geometry={mar} material={m('#3b82f6')} position={[0, 1.15, 0]} castShadow raycast={sinRaycast} />
          <mesh geometry={tierra} material={m('#4ade80', { roughness: 0.8 })} position={[0, 1.15, 0]} scale={[1, 0.6, 0.7]} raycast={sinRaycast} />
        </group>
      );
    case 'canaleta':
      return (
        <group>
          <B p={[0, 0.015, 0]} t={[3.0, 0.03, 0.14]} c={m('#4b5563')} />
          {COLORES_CABLE.slice(0, 3).map((c, i) => <B key={c} p={[0, 0.034, -0.04 + i * 0.04]} t={[2.96, 0.012, 0.025]} c={m(c)} />)}
        </group>
      );
    case 'taza':
      return (
        <group>
          <C p={[0, 0.05, 0]} rad={0.04} alto={0.1} c={m('#f4f1ea')} />
          <mesh geometry={asaTaza} material={m('#f4f1ea')} position={[0.045, 0.05, 0]} raycast={sinRaycast} />
          <C p={[0, 0.098, 0]} rad={0.034} alto={0.005} c={m('#5b3a29')} />
        </group>
      );
    case 'lupa':
      return (
        <group rotation-y={0.6}>
          <mesh geometry={aroLupa} material={m('#2b2e33')} position={[0, 0.015, 0]} rotation-x={Math.PI / 2} scale={0.5} raycast={sinRaycast} />
          <C p={[0, 0.012, 0]} rad={0.055} alto={0.006} c={m('#bfe3f2', { roughness: 0.1 })} />
          <B p={[0.13, 0.015, 0]} t={[0.14, 0.02, 0.025]} c={m('#5b3a29')} />
        </group>
      );
    case 'lupaGrande':
      return (
        <group>
          <C p={[0, 0.02, 0]} rad={0.2} alto={0.04} c={m('#2b2e33')} />
          <C p={[0, 0.6, 0]} rad={0.025} alto={1.2} c={m('#2b2e33')} />
          <group position-y={1.45} rotation-x={-0.3}>
            <mesh geometry={aroLupa} material={m('#8E6CD8')} raycast={sinRaycast} castShadow />
            <C p={[0, 0, 0]} rad={0.2} alto={0.01} c={m('#cfe7ef', { roughness: 0.05 })} r={[Math.PI / 2, 0, 0]} />
          </group>
        </group>
      );
    case 'carpetas':
      return (
        <group>
          {['#8E6CD8', '#e7e2d8', '#3D8BE0', '#E0B43C'].map((c, i) => (
            <B key={c} p={[(i % 2) * 0.01, 0.012 + i * 0.022, 0]} t={[0.24, 0.02, 0.32]} c={m(c)} r={[0, i * 0.08, 0]} />
          ))}
        </group>
      );
    case 'mesaDibujo':
      return (
        <group>
          {[-0.4, 0.4].map((x) => <B key={x} p={[x, 0.4, 0]} t={[0.05, 0.8, 0.5]} c={m('#2b2e33')} />)}
          <group position-y={0.9} rotation-x={-0.45}>
            <B p={[0, 0, 0]} t={[1.0, 0.04, 0.7]} c={m('#e8dcc4')} />
            <B p={[0.15, 0.03, 0]} t={[0.42, 0.015, 0.3]} c={m('#1f2329')} />
            <B p={[0.15, 0.04, 0]} t={[0.36, 0.006, 0.24]} c={m('#3D8BE0', { emissive: '#3D8BE0', emissiveIntensity: 0.4 })} />
            <B p={[-0.3, 0.03, 0.05]} t={[0.18, 0.012, 0.012]} c={m('#F07167')} r={[0, 0.5, 0]} />
          </group>
        </group>
      );
    case 'maquetas':
      return (
        <group>
          <B p={[0, 0.68, 0]} t={[0.6, 0.04, 0.5]} c={m('#d6c3a0')} />
          {[-0.22, 0.22].map((x) => <B key={x} p={[x, 0.33, 0]} t={[0.04, 0.66, 0.4]} c={m('#8a6141')} />)}
          <B p={[-0.12, 0.79, -0.05]} t={[0.2, 0.18, 0.14]} c={m('#fafaf7')} />
          <B p={[0.12, 0.76, 0.06]} t={[0.08, 0.14, 0.01]} c={m('#fafaf7')} r={[-0.3, 0.2, 0]} />
          <B p={[0.12, 0.72, -0.1]} t={[0.18, 0.06, 0.12]} c={m('#f1e3b0')} />
        </group>
      );
    case 'escudo':
      return (
        <group>
          <C p={[0, 0.7, 0]} rad={0.03} alto={1.4} c={m('#2b2e33')} />
          <group position-y={1.55}>
            <mesh geometry={escudoGeo} material={m('#22A6A1')} rotation-x={Math.PI / 2} scale={[0.32, 0.05, 0.38]} castShadow raycast={sinRaycast} />
            <B p={[0, -0.04, 0.035]} t={[0.14, 0.12, 0.04]} c={m('#e0b43c', { metalness: 0.5 })} />
            <mesh geometry={aroCandado} material={m('#d1d5db', { metalness: 0.6 })} position={[0, 0.05, 0.035]} raycast={sinRaycast} />
          </group>
        </group>
      );
    case 'audifonos':
      return (
        <group rotation-y={0.4}>
          <mesh geometry={diademaAudifonos} material={m('#1f2329')} position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} raycast={sinRaycast} />
          {[-0.09, 0.09].map((x) => <C key={x} p={[x, 0.02, 0]} rad={0.04} alto={0.035} c={m('#D85A9C')} />)}
        </group>
      );
    case 'cartel':
      return (
        <group>
          {[-0.28, 0.28].map((x) => <B key={x} p={[x, 0.75, 0]} t={[0.03, 1.5, 0.03]} c={m('#2b2e33')} />)}
          <B p={[0, 1.15, 0]} t={[0.62, 0.86, 0.02]} c={m('#D85A9C')} />
          <B p={[0, 1.38, 0.012]} t={[0.5, 0.18, 0.005]} c={m('#fafaf7')} />
          <mesh geometry={esfera} material={m('#facc15')} position={[0, 1.08, 0.015]} scale={[0.16, 0.16, 0.01]} raycast={sinRaycast} />
          <B p={[0, 0.85, 0.012]} t={[0.36, 0.08, 0.005]} c={m('#1f2329')} />
        </group>
      );
    case 'calculadora':
      return (
        <group rotation-y={-0.3}>
          <B p={[0, 0.02, 0]} t={[0.2, 0.04, 0.28]} c={m('#374151')} />
          <B p={[0, 0.042, -0.09]} t={[0.16, 0.006, 0.06]} c={m('#bbf7d0', { emissive: '#4ade80', emissiveIntensity: 0.3 })} />
          {[0, 1, 2].map((f) => [0, 1, 2].map((c2) => (
            <B key={`${f}-${c2}`} p={[-0.055 + c2 * 0.055, 0.044, -0.01 + f * 0.05]} t={[0.04, 0.01, 0.035]} c={m(f === 2 && c2 === 2 ? '#E07A3D' : '#d1d5db')} />
          )))}
        </group>
      );
    case 'cuadroGrafica':
      return (
        <group position-y={1.5}>
          <B p={[0, 0, 0]} t={[0.95, 0.72, 0.04]} c={m('#2b2e33')} />
          <B p={[0, 0, 0.022]} t={[0.85, 0.62, 0.005]} c={m('#fafaf7')} />
          {[0.12, 0.2, 0.3, 0.42].map((h, i) => (
            <B key={i} p={[-0.27 + i * 0.18, -0.26 + h / 2, 0.027]} t={[0.11, h, 0.005]} c={m('#E0B43C')} />
          ))}
        </group>
      );
    case 'baliza':
      return <Baliza />;
    case 'luzEstado':
      return <LuzEstado />;
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------
// Detalles animados que leen el estado (Zustand). Cambian materiales en useFrame.
// ---------------------------------------------------------------------------------------

/**
 * Semáforo de pruebas de Calidad, según las corridas: rojo si hay pruebas en rojo (Brayan las
 * acaba de escribir y esperan la implementación) o un PR con el CI en rojo; amarillo mientras
 * corre la suite completa; verde si todo pasó.
 */
function Semaforo() {
  const color = useMundo((s) => {
    const pasos = s.corridas.filter((c) => c.estado === 'en_curso' && corridaAbierta(c)).map((c) => pasoDe(c, s.peticiones)?.id ?? '');
    if (s.prs.some((p) => p.estado === 'abierto' && p.ci === 'rojo') || pasos.some((id) => id.endsWith('-pruebas') || id.endsWith('-prueba'))) return 'rojo';
    if (pasos.some((id) => id.endsWith('-suite'))) return 'amarillo';
    return 'verde';
  });
  const luces: [string, string, string, number][] = [
    ['rojo', '#ef4444', '#7f1d1d', 1.93], ['amarillo', '#facc15', '#713f12', 1.75], ['verde', '#22c55e', '#14532d', 1.57],
  ];
  return (
    <group>
      <C p={[0, 0.8, 0]} rad={0.03} alto={1.6} c={m('#2b2e33')} />
      <B p={[0, 1.75, 0]} t={[0.22, 0.6, 0.18]} c={m('#1f2329')} />
      {luces.map(([id, encendido, apagado, y]) => (
        <mesh key={id} geometry={esfera} position={[0, y, 0.09]} scale={0.065} raycast={sinRaycast}
          material={id === color ? m(encendido, { emissive: encendido, emissiveIntensity: 1.8 }) : m(apagado)} />
      ))}
    </group>
  );
}

const balizaMat = new MeshStandardMaterial({ color: '#7f1d1d', emissive: '#ef4444', emissiveIntensity: 0 });
const luzMat = new MeshStandardMaterial({ color: '#22c55e', emissive: '#22c55e', emissiveIntensity: 1.5 });

/** Baliza sobre la pantalla de Auditoría: parpadea en rojo mientras haya hallazgos nuevos. */
function Baliza() {
  const nuevos = useMundo((s) => s.hallazgos.some((h) => h.estado === 'nuevo'));
  useFrame(({ clock }) => {
    balizaMat.emissiveIntensity = nuevos ? 1 + Math.max(0, Math.sin(clock.elapsedTime * 6)) * 2 : 0;
    balizaMat.color.set(nuevos ? '#ef4444' : '#4b1a1a');
  });
  return (
    <group>
      <C p={[0, 0.02, 0]} rad={0.06} alto={0.04} c={m('#1f2329')} />
      <mesh geometry={esfera} material={balizaMat} position-y={0.07} scale={[0.055, 0.07, 0.055]} raycast={sinRaycast} />
    </group>
  );
}

/** Luz de estado del servidor de DevSecOps: roja con errores en producción sobre el umbral o un PR con el CI en rojo; verde si todo anda bien. */
function LuzEstado() {
  const alerta = useMundo((s) => s.metricas.erroresProduccion > 0 || s.prs.some((p) => p.estado === 'abierto' && p.ci === 'rojo'));
  useFrame(({ clock }) => {
    luzMat.color.set(alerta ? '#ef4444' : '#22c55e');
    luzMat.emissive.set(alerta ? '#ef4444' : '#22c55e');
    luzMat.emissiveIntensity = alerta ? 1.2 + Math.max(0, Math.sin(clock.elapsedTime * 5)) * 1.8 : 1.4;
  });
  return (
    <group>
      <B p={[0, 0.02, 0]} t={[0.16, 0.04, 0.16]} c={m('#1f2329')} />
      <mesh geometry={esfera} material={luzMat} position-y={0.08} scale={0.06} raycast={sinRaycast} />
    </group>
  );
}

export function AreaProps() {
  const props = useMemo(() => decoracionAreas.filter((d) => esPropArea(d.objeto)), []);
  // Luces de los racks: fijas en reposo; parpadean solo mientras Desarrollo tiene un paso en curso
  // (con el servidor, desde la fase 11; en la Demostración, según el guion).
  const desarrolloTrabaja = useMundo((s) =>
    s.corridas.some((c) => c.estado === 'en_curso' && pasoDe(c, s.peticiones)?.areaId === 'desarrollo'));
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const parpadeo = desarrolloTrabaja ? 1 : 0;
    ledVerde.emissiveIntensity = 1.2 + Math.sin(t * 3.1) * 0.6 * parpadeo;
    ledAzul.emissiveIntensity = 1.2 + Math.sin(t * 4.3 + 1) * 0.7 * parpadeo;
    ledNaranja.emissiveIntensity = 1.2 + Math.sin(t * 2.2 + 2) * 0.6 * parpadeo;
  });
  return (
    <group>
      {props.map((p, i) => (
        <group key={i} position={[p.pos[0], 0, p.pos[1]]} rotation-y={grad(p.rotY ?? 0)}>
          <Prop tipo={p.objeto as PropArea} />
        </group>
      ))}
    </group>
  );
}
