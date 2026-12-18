// Conversar desde el celular: la lista de coordinadores (con el color de su área y su modelo) y,
// al tocar uno, el chat a pantalla completa con "Pedir opinión formal".
import { ChevronRight } from 'lucide-react';
import { esCoordinador, useMundo } from '@/store/mundo';
import { Chat } from '@/ui/Chat';
import { ChipModelo } from '@/ui/ChipModelo';
import { useMovil } from './estado';
import { Pantalla } from './Pantalla';

export function ListaConversar() {
  const areas = useMundo((s) => s.areas);
  const personajes = useMundo((s) => s.personajes);
  const orden = new Map(areas.map((a, i) => [a.id, i]));
  const coordinadores = Object.values(personajes).filter(esCoordinador)
    .sort((a, b) => (orden.get(a.areaId) ?? 99) - (orden.get(b.areaId) ?? 99));
  return (
    <Pantalla titulo="Conversar">
      <div className="flex flex-col gap-2">
        {coordinadores.map((p) => {
          const area = areas.find((a) => a.id === p.areaId);
          return (
            <button key={p.id} onClick={() => useMovil.getState().abrir({ chat: p.id })}
              className="flex min-h-16 items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5 text-left ring-1 ring-white/8">
              <span className="grid size-11 shrink-0 place-items-center rounded-full text-[16px] font-bold text-white" style={{ background: area?.color ?? '#555' }}>
                {p.nombre.slice(0, 1)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[15.5px] font-semibold">{p.nombre} <ChipModelo personaje={p} className="text-[10.5px]" /></span>
                <span className="block truncate text-[13px] text-neutral-400">{p.rol}{area ? ` · ${area.nombre}` : ''}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-neutral-500" />
            </button>
          );
        })}
      </div>
    </Pantalla>
  );
}

export function ChatMovil({ id }: { id: string }) {
  const p = useMundo((s) => s.personajes[id]);
  return (
    <Pantalla titulo={p ? `Chat con ${p.nombre}` : 'Chat'} sinScroll className="flex flex-col pt-1">
      <Chat coordinadorId={id} completa />
    </Pantalla>
  );
}
