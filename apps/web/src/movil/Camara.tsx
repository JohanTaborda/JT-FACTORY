// Cámara de vigilancia del celular: la oficina 3D en vivo, en vista general y solo para mirar
// (no se toca a nadie ni se abren paneles). Con un dedo se mueve y con dos se acerca: el pellizco
// va a la cámara 3D, que vuelve a dibujar la escena nítida, en lugar de agrandar la página. La escena se descarga al abrirla y se libera al cerrarla:
// al desmontar el Canvas, React Three Fiber suelta el contexto WebGL.
import { lazy, Suspense, useEffect } from 'react';
import { X } from 'lucide-react';
import { DEMOSTRACION } from '@/net/modo';
import { useUi } from '@/store/ui';
import { useMovil } from './estado';

const Office = lazy(() => import('@/scene/Office').then((m) => ({ default: m.Office })));

export function Camara() {
  useEffect(() => { useUi.getState().enfocar({ tipo: 'general' }); }, []);
  return (
    <div className="fixed inset-0 z-40 bg-[#0b0d10]">
      <div className="pointer-events-none absolute inset-0 [&_*]:!pointer-events-none [&_canvas]:!pointer-events-auto [&_canvas]:touch-none">
        <Suspense fallback={<p className="grid h-full place-items-center text-[15px] text-neutral-400">Conectando cámara…</p>}>
          <Office camara />
        </Suspense>
      </div>
      <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)]">
        <span className="flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[13px] font-bold tracking-wide text-white">
          <span className="size-2.5 animate-pulse rounded-full bg-red-500" />
          {DEMOSTRACION ? 'DEMOSTRACIÓN' : 'EN VIVO'}
        </span>
        <button aria-label="Cerrar la cámara" onClick={() => useMovil.getState().volver()}
          className="grid size-11 place-items-center rounded-full bg-black/60 text-white">
          <X className="size-6" />
        </button>
      </div>
      {/* La terraza es ancha: en vertical se ve pequeña. */}
      <p className="absolute inset-x-0 bottom-0 hidden pb-[max(env(safe-area-inset-bottom),16px)] text-center text-[14px] font-medium text-white/85 portrait:block">
        <span className="rounded-full bg-black/60 px-3 py-1.5">Gira el celular para verla más grande</span>
      </p>
    </div>
  );
}
