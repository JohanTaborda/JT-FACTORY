// Contenedor de los paneles flotantes: fondo oscuro semitransparente y bordes redondeados.
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Panel({ children, className, titulo, extra }: { children: ReactNode; className?: string; titulo?: string; extra?: ReactNode }) {
  return (
    <section className={cn('pointer-events-auto flex min-h-0 flex-col rounded-xl bg-neutral-900/82 text-neutral-100 shadow-xl ring-1 ring-white/10 backdrop-blur-md', className)}>
      {titulo && (
        <header className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
          <h2 className="text-[11px] font-semibold tracking-wide text-neutral-400">{titulo}</h2>
          {extra}
        </header>
      )}
      {children}
    </section>
  );
}
