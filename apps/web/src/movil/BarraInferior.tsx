// Barra inferior del celular: las 5 pestañas, con los pendientes de Johan en un globo rojo.
import { Activity, ChartColumn, Ellipsis, ListChecks, Workflow } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ordenarDecisiones, useMundo } from '@/store/mundo';
import { useMovil, type PestanaMovil } from './estado';

const PESTANAS: { id: PestanaMovil; texto: string; Icono: typeof Activity }[] = [
  { id: 'decisiones', texto: 'Decisiones', Icono: ListChecks },
  { id: 'corridas', texto: 'Corridas', Icono: Workflow },
  { id: 'actividad', texto: 'Actividad', Icono: Activity },
  { id: 'numeros', texto: 'Números', Icono: ChartColumn },
  { id: 'mas', texto: 'Más', Icono: Ellipsis },
];

export function BarraInferior() {
  const pestana = useMovil((s) => s.pestana);
  const pendientes = useMundo((s) => ordenarDecisiones(s.decisiones, s.hallazgos).length);
  return (
    <nav className="grid shrink-0 grid-cols-5 gap-0.5 border-t border-white/8 bg-[#0f1115] px-2 pt-1.5 pb-[max(env(safe-area-inset-bottom),8px)]">
      {PESTANAS.map(({ id, texto, Icono }) => (
        <button key={id} onClick={() => useMovil.getState().irA(id)} aria-current={pestana === id ? 'page' : undefined}
          className={cn('relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold',
            pestana === id ? 'bg-[#3D8BE0]/20 text-[#8cc0f5]' : 'text-neutral-400')}>
          <Icono className="size-[22px]" />
          {texto}
          {id === 'decisiones' && pendientes > 0 && (
            <span className="absolute top-1 left-1/2 ml-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
              {pendientes}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}
