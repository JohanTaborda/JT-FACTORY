// Actividad: registro en vivo con hora, área en su color y etiquetas como IMPORTANTE, agrupado
// por día con un separador de fecha. Al hacer clic en una línea, la cámara va al área; en un hito
// del seguimiento de repositorios, el clic (o Enter / Espacio) despliega la lista de nombres.
import { useState } from 'react';
import type { EtiquetaActividad, LineaActividad } from '@jt/shared';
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
  return (
    <Panel titulo="Actividad" className="min-h-[40px] flex-1"
      extra={<span className="flex items-center gap-1 text-[10px] text-emerald-400"><span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />en vivo</span>}>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        <ListaActividad />
      </div>
    </Panel>
  );
}

/**
 * Las líneas agrupadas por día. `grande` (celular): letra mayor, líneas a todo el ancho y sin mover
 * la cámara al tocarlas (no hay escena).
 */
export function ListaActividad({ grande }: { grande?: boolean }) {
  const actividad = useMundo((s) => s.actividad);
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) => setAbiertas((a) => {
    const b = new Set(a);
    if (!b.delete(id)) b.add(id);
    return b;
  });

  return (
    <div className={cn(grande && 'actividad-grande')}>
        {agruparPorDia(actividad, (l) => l.fecha).map((g) => (
          <div key={g.dia}>
            <SeparadorDia fecha={g.dia} />
            {g.items.map((l) => (l.repositorios?.length
              ? <LineaRepositorios key={l.id} linea={l} abierta={abiertas.has(l.id)} alternar={() => alternar(l.id)} />
              : grande ? (
                <div key={l.id} className="flex w-full gap-2 rounded-md px-1.5 py-1">
                  <Contenido linea={l} />
                </div>
              ) : (
                <button key={l.id} onClick={() => useUi.getState().enfocar({ tipo: 'area', areaId: l.areaId })}
                  className="flex w-full gap-2 rounded-md px-1.5 py-1 text-left hover:bg-white/6">
                  <Contenido linea={l} />
                </button>
              )))}
          </div>
        ))}
    </div>
  );
}

function Contenido({ linea: l, abierta }: { linea: LineaActividad; abierta?: boolean }) {
  return (
    <>
      <span className="mt-px shrink-0 font-mono text-[10px] text-neutral-500">{hora(l.fecha)}</span>
      <span className="min-w-0 text-[11.5px] leading-snug text-neutral-200">
        <EtiquetaArea areaId={l.areaId} corta /> {l.texto}
        {l.etiqueta && <span className={cn('ml-1 rounded px-1 py-px text-[9px] font-bold', ETIQUETA[l.etiqueta])}>{l.etiqueta}</span>}
        {abierta !== undefined && <span aria-hidden className="ml-1 text-[10px] text-neutral-500">{abierta ? '▾' : '▸'}</span>}
      </span>
    </>
  );
}

/** Hito del seguimiento de repositorios: la línea compacta de siempre y, al desplegarla, los nombres. */
function LineaRepositorios({ linea: l, abierta, alternar }: { linea: LineaActividad; abierta: boolean; alternar: () => void }) {
  const lista = `actividad-${l.id}-repositorios`;
  return (
    <div>
      {/* Un botón: Enter y Espacio lo despliegan igual que el clic. */}
      <button type="button" onClick={alternar} aria-expanded={abierta} aria-controls={lista}
        className="flex w-full gap-2 rounded-md px-1.5 py-1 text-left hover:bg-white/6">
        <Contenido linea={l} abierta={abierta} />
      </button>
      {abierta && (
        <ul id={lista} className="mb-1 ml-[46px] max-h-32 overflow-y-auto rounded-md bg-white/4 px-2 py-1 font-mono text-[10.5px] leading-relaxed text-neutral-400">
          {l.repositorios!.map((r) => <li key={r} className="truncate" title={r}>{r}</li>)}
        </ul>
      )}
    </div>
  );
}
