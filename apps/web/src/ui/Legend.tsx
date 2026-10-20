// Leyenda de los chips de modelo: Sonnet, Haiku, Sin IA (figurantes) y Tú.
import { RotateCcw, RotateCw } from 'lucide-react';
import { girarCamara } from '@/scene/CameraRig';
import { CHIPS } from './ChipModelo';

export function Legend() {
  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 z-10 flex items-center gap-3 rounded-lg bg-neutral-900/80 px-3 py-1.5 text-[10.5px] text-neutral-300 ring-1 ring-white/10 backdrop-blur-md">
      {(['sonnet', 'haiku', 'sinIA', 'tu'] as const).map((k) => (
        <span key={k} className="flex items-center gap-1.5"><span className={`size-2 rounded-full ${CHIPS[k].punto}`} />{k === 'sinIA' ? 'Sin IA (empleados)' : CHIPS[k].texto}</span>
      ))}
    </div>
  );
}

/** Giros de 90° de la cámara (no hay rotación libre). */
export function Giro() {
  return (
    <div className="pointer-events-auto absolute right-[352px] bottom-3 z-10 flex gap-1 rounded-lg bg-neutral-900/80 p-1 ring-1 ring-white/10 backdrop-blur-md">
      <button className="grid size-7 place-items-center rounded-md text-neutral-300 hover:bg-white/10 hover:text-white" onClick={() => girarCamara.pedir(-1)} aria-label="Girar a la izquierda"><RotateCcw className="size-4" /></button>
      <button className="grid size-7 place-items-center rounded-md text-neutral-300 hover:bg-white/10 hover:text-white" onClick={() => girarCamara.pedir(1)} aria-label="Girar a la derecha"><RotateCw className="size-4" /></button>
    </div>
  );
}
