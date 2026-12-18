// Encabezado del celular: nombre, estado del servidor y la franja con los 3 contadores que
// importan fuera del PC. Un toque en un contador abre su detalle, como en el PC.
import { Cctv, Music } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi, type Contador } from '@/store/ui';
import { EstadoServidorInsignia } from '@/ui/Hud';
import { textoContadores } from '@/ui/contadores';
import { useNiveles } from '@/ui/reglas';
import { useMovil } from './estado';
import { useMusica } from '@/musica';

const FRANJA: { id: Exclude<Contador, 'fecha'>; etiqueta: string }[] = [
  { id: 'esperan', etiqueta: 'esperan a Johan' },
  { id: 'curso', etiqueta: 'en curso' },
  { id: 'prs', etiqueta: 'PRs por revisar' },
];

const TONO = {
  rojo: 'bg-red-500/15 text-red-200 ring-red-400/40',
  ambar: 'bg-amber-500/15 text-amber-200 ring-amber-400/40',
  normal: 'bg-white/5 text-neutral-200 ring-white/10',
} as const;

function BotonMusica() {
  const sonando = useMusica((s) => s.sonando);
  const prendida = useMusica((s) => s.prendida);
  return (
    <button data-musica aria-pressed={sonando} aria-label={sonando ? 'Apagar la música' : 'Prender la música tranquila'}
      onClick={() => useMusica.getState().alternar()}
      className={cn('grid size-10 shrink-0 place-items-center rounded-full ring-1',
        sonando ? 'bg-white text-neutral-900 ring-white' : prendida ? 'bg-white/8 text-neutral-100 ring-sky-400/60' : 'bg-white/8 text-neutral-100 ring-white/10')}>
      <Music className="size-5" />
    </button>
  );
}

export function Encabezado() {
  // Se calcula fuera del selector: el selector tiene que devolver lo mismo mientras el estado no cambie.
  const cargado = useMundo((s) => s.cargado);
  const metricas = useMundo((s) => s.metricas);
  const pendientes = useMundo((s) => s.pendientes);
  const texto = textoContadores({ cargado, metricas, pendientes });
  const niveles = useNiveles();
  return (
    <header className="shrink-0 border-b border-white/8 bg-[#0f1115] px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-lg bg-[#E0B43C] text-[13px] font-black text-neutral-900">JT</span>
        <span className="text-[19px] font-bold tracking-tight">JT Factory</span>
        <EstadoServidorInsignia grande />
        <BotonMusica />
        <button aria-label="Cámara de vigilancia: ver la oficina" onClick={() => useMovil.getState().abrir('camara')}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-white/8 text-neutral-100 ring-1 ring-white/10">
          <Cctv className="size-5" />
        </button>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto [scrollbar-width:none]">
        {FRANJA.map(({ id, etiqueta }) => {
          const t = texto[id];
          const nivel = niveles[id] ?? 'normal';
          return (
            <button key={id} onClick={() => useUi.getState().abrirDetalle(id)}
              className={cn('flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap ring-1', TONO[nivel])}>
              <span className="text-[15px] font-bold">{t.valor}</span>
              <span className="font-medium opacity-80">{etiqueta}{id === 'curso' && t.extra ? ` ${t.extra}` : ''}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
}
