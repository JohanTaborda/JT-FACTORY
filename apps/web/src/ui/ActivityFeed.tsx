// Actividad: registro en vivo con hora, área en su color y etiquetas como IMPORTANTE, agrupado
// por día con un separador de fecha. Al hacer clic en una línea, la cámara va al área.
import type { EtiquetaActividad } from '@jt/shared';
import { hora } from '@jt/shared';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { EtiquetaArea } from './DecisionCards';
import { Panel } from './Panel';
import { SeparadorDia } from './SeparadorDia';
import { agruparPorDia } from './formato';

const ETIQUETA: Record<EtiquetaActividad, string> = {
  IMPORTANTE: 'bg-amber-400 text-neutral-900',
  'CRÍTICO': 'bg-red-500 text-white',
  MENOR: 'bg-yellow-200 text-neutral-900',
  'DECISIÓN': 'bg-sky-500 text-white',
};

export function ActivityFeed() {
  const actividad = useMundo((s) => s.actividad);
  return (
    <Panel titulo="Actividad" className="min-h-[40px] flex-1"
      extra={<span className="flex items-center gap-1 text-[10px] text-emerald-400"><span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />en vivo</span>}>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {agruparPorDia(actividad, (l) => l.fecha).map((g) => (
          <div key={g.dia}>
            <SeparadorDia fecha={g.dia} />
            {g.items.map((l) => (
              <button key={l.id} onClick={() => useUi.getState().enfocar({ tipo: 'area', areaId: l.areaId })}
                className="flex w-full gap-2 rounded-md px-1.5 py-1 text-left hover:bg-white/6">
                <span className="mt-px shrink-0 font-mono text-[10px] text-neutral-500">{hora(l.fecha)}</span>
                <span className="min-w-0 text-[11.5px] leading-snug text-neutral-200">
                  <EtiquetaArea areaId={l.areaId} corta /> {l.texto}
                  {l.etiqueta && <span className={cn('ml-1 rounded px-1 py-px text-[9px] font-bold', ETIQUETA[l.etiqueta])}>{l.etiqueta}</span>}
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </Panel>
  );
}
