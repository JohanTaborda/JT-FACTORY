// Una pantalla del celular que se abre encima de las pestañas (pedir, conversar, proyectos…), con
// ← Volver arriba. El botón atrás del navegador también la cierra (ver estado.ts).
import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useMovil } from './estado';

export function Pantalla({ titulo, children, className, sinScroll }: { titulo: ReactNode; children: ReactNode; className?: string; sinScroll?: boolean }) {
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0f1115]">
      <header className="flex shrink-0 items-center gap-1 border-b border-white/8 px-2 pt-[max(env(safe-area-inset-top),8px)] pb-2">
        <button onClick={() => useMovil.getState().volver()} aria-label="Volver"
          className="flex h-11 items-center gap-0.5 rounded-lg px-2 text-[15px] font-semibold text-[#8cc0f5]">
          <ChevronLeft className="size-6" /> Volver
        </button>
        <h1 className="min-w-0 flex-1 truncate pr-3 text-right text-[16px] font-semibold">{titulo}</h1>
      </header>
      <div className={cn('min-h-0 flex-1', !sinScroll && 'overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(env(safe-area-inset-bottom),24px)]', className)}>
        {children}
      </div>
    </div>
  );
}
