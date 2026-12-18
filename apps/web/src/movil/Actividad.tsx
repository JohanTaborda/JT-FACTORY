// Actividad en el celular: el mismo registro en vivo del PC, agrupado por día, con letra legible.
import { ListaActividad } from '@/ui/ActivityFeed';

export function Actividad() {
  return (
    <div>
      <p className="mb-1 flex items-center gap-1.5 text-[13px] text-emerald-400">
        <span className="size-2 animate-pulse rounded-full bg-emerald-400" /> En vivo
      </p>
      <ListaActividad grande />
    </div>
  );
}
