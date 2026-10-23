// Separador de día centrado para los registros (Actividad, En vivo y el Historial de la bandeja):
// "Hoy · 22/10/2026", "Ayer · 21/10/2026" y luego dd/mm/aaaa, en hora de Bogotá.
import { ahora } from '@jt/shared';
import { cn } from '@/lib/utils';
import { etiquetaDia } from './formato';

/** `fondo`: sobre la escena (sin panel detrás), la fecha va en una pastilla para leerse. */
export function SeparadorDia({ fecha, fondo = false }: { fecha: string; fondo?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-1 font-sans" role="separator" aria-label={etiquetaDia(fecha, ahora())}>
      <span className={cn('h-px flex-1', fondo ? 'bg-white/20' : 'bg-white/10')} />
      <span className={cn('shrink-0 text-[10px] font-semibold tracking-wide text-neutral-400',
        fondo && 'pointer-events-auto rounded-full bg-neutral-900/80 px-2 py-0.5 text-neutral-300 ring-1 ring-white/10 backdrop-blur-md')}>
        {etiquetaDia(fecha, ahora())}
      </span>
      <span className={cn('h-px flex-1', fondo ? 'bg-white/20' : 'bg-white/10')} />
    </div>
  );
}
