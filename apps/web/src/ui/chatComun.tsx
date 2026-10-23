// Piezas comunes del chat con un personaje y del chat de la junta: el texto que aparece por
// palabras a ritmo constante, la burbuja de ancho fijo, el scroll que sigue la respuesta solo si
// estás al final y el panel grande (Expandir), que se abre sobre la escena atenuada.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Lightbulb, Maximize2, Minimize2 } from 'lucide-react';
import { extraerPropuestas } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useUi } from '@/store/ui';

/** Ritmo de escritura: una palabra cada tanto, sin importar cómo lleguen los fragmentos. */
const MS_POR_PALABRA = 35;

/**
 * Muestra `texto` por palabras a un ritmo constante, con un cursor mientras falta texto o la IA
 * sigue escribiendo. Un mensaje que ya estaba completo al abrir el chat se muestra entero.
 */
export function TextoEscrito({ texto, vivo }: { texto: string; vivo: boolean }) {
  const palabras = useMemo(() => texto.match(/\s*\S+/g) ?? [], [texto]);
  const [n, setN] = useState(() => (vivo ? 0 : Number.POSITIVE_INFINITY));
  const faltan = n < palabras.length;
  useEffect(() => {
    if (!faltan) return;
    const t = setTimeout(() => setN((x) => x + 1), MS_POR_PALABRA);
    return () => clearTimeout(t);
  }, [faltan, n]);
  // Mientras se escribe, una línea que empieza a ser "PROPUESTA" no se muestra como texto.
  const visible = palabras.slice(0, n).join('').trimStart().replace(/\n\s*[*_]*\s*propuesta\s*[*_]*\s*$/i, '');
  return <TextoConPropuestas texto={visible} cursor={vivo || faltan} />;
}

/** Un mensaje con sus líneas PROPUESTA convertidas en tarjetas pequeñas (van a la bandeja de Johan). */
export function TextoConPropuestas({ texto, cursor = false }: { texto: string; cursor?: boolean }) {
  const { cuerpo, propuestas } = extraerPropuestas(texto);
  return (
    <>
      {cuerpo}
      {cursor && !propuestas.length && <span aria-hidden className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[2px] animate-pulse rounded-full bg-current opacity-80" />}
      {propuestas.map((p, i) => (
        <span key={i} className="mt-2 flex items-start gap-2 rounded-lg bg-amber-400/10 px-2.5 py-2 text-[13.5px] leading-snug whitespace-normal text-amber-50 ring-1 ring-amber-300/35">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-300" />
          <span>
            <span className="block text-[10px] font-bold tracking-wide text-amber-300 uppercase">Propuesta · en tu bandeja</span>
            {p}
          </span>
        </span>
      ))}
    </>
  );
}

/** "Mariana está escribiendo…" mientras la respuesta no tiene texto todavía (en lugar de una burbuja vacía). */
export function Escribiendo({ nombre, color }: { nombre: string; color?: string }) {
  return (
    <div className="flex items-center gap-2 text-[13px] text-neutral-300" role="status">
      <span className="flex gap-1 rounded-2xl rounded-bl-sm bg-neutral-800 px-3 py-2.5 ring-1 ring-white/10">
        {[0, 150, 300].map((d) => <span key={d} className="size-1.5 animate-bounce rounded-full bg-neutral-300" style={{ animationDelay: `${d}ms` }} />)}
      </span>
      <span><span className="font-semibold" style={color ? { color } : undefined}>{nombre}</span> está escribiendo…</span>
    </div>
  );
}

/** Burbuja de ancho fijo (las líneas no saltan mientras crece), letra de 15 px e interlineado amplio. */
export function Burbuja({ deJohan, texto, vivo = false, encabezado, pie }: {
  deJohan: boolean; texto: string; vivo?: boolean; encabezado?: ReactNode; pie?: ReactNode;
}) {
  return (
    <div className={cn('flex flex-col', deJohan ? 'items-end' : 'items-start')}>
      {encabezado}
      <div className={cn('rounded-2xl px-3.5 py-2 text-[15px] leading-[1.6] break-words whitespace-pre-wrap',
        deJohan ? 'max-w-[85%] rounded-br-sm bg-[#E0B43C] text-neutral-950' : 'w-[92%] rounded-bl-sm bg-neutral-800 text-neutral-50 ring-1 ring-white/10')}>
        {deJohan ? texto : <TextoEscrito texto={texto} vivo={vivo} />}
      </div>
      {pie}
    </div>
  );
}

/**
 * Scroll del chat: sigue lo que se escribe solo mientras estás al final; si subiste a leer, no te
 * mueve. `pegar()` vuelve al final (por ejemplo, al enviar un mensaje).
 */
export function useScrollPegado() {
  const pegado = useRef(true);
  const caja = useRef<HTMLDivElement | null>(null);
  const limpiar = useRef<() => void>(() => {});
  const alFinal = () => { if (caja.current) caja.current.scrollTop = caja.current.scrollHeight; };

  const ref = useCallback((c: HTMLDivElement | null) => {
    limpiar.current();
    caja.current = c;
    if (!c) return;
    const alScroll = () => { pegado.current = c.scrollHeight - c.scrollTop - c.clientHeight < 40; };
    const observador = new ResizeObserver(() => { if (pegado.current) c.scrollTop = c.scrollHeight; });
    observador.observe(c);
    if (c.firstElementChild) observador.observe(c.firstElementChild);
    c.addEventListener('scroll', alScroll, { passive: true });
    c.scrollTop = c.scrollHeight;
    pegado.current = true;
    limpiar.current = () => { observador.disconnect(); c.removeEventListener('scroll', alScroll); };
  }, []);

  return { ref, pegar: () => { pegado.current = true; alFinal(); } };
}

/** Botón Expandir / Reducir del chat (Esc también lo reduce). */
export function BotonExpandir() {
  const expandido = useUi((s) => s.chatExpandido);
  const Icono = expandido ? Minimize2 : Maximize2;
  return (
    <Button size="icon-xs" variant="ghost" className="text-neutral-400 hover:bg-white/10 hover:text-white"
      onClick={() => useUi.getState().setChatExpandido(!expandido)}
      title={expandido ? 'Volver al tamaño normal (Esc)' : 'Expandir el chat'} aria-label={expandido ? 'Reducir el chat' : 'Expandir el chat'}>
      <Icono />
    </Button>
  );
}

/**
 * Con el chat expandido, su contenido se abre en un panel grande (unos 720 px de ancho y alto
 * completo) sobre la escena atenuada; en el panel normal queda un aviso para volver.
 */
export function ChatExpandible({ children }: { children: ReactNode }) {
  const expandido = useUi((s) => s.chatExpandido);
  if (!expandido) return <>{children}</>;
  return (
    <>
      <div className="flex flex-1 items-center justify-center px-3 py-4 text-center text-[11.5px] text-neutral-400">
        <span>El chat está abierto en grande. <button className="font-semibold text-neutral-200 underline-offset-2 hover:underline" onClick={() => useUi.getState().setChatExpandido(false)}>Volver aquí</button></span>
      </div>
      {createPortal(
        <div className="dark fixed inset-0 z-[60] font-sans text-neutral-100">
          <div className="absolute inset-0 bg-neutral-950/55" onClick={() => useUi.getState().setChatExpandido(false)} />
          <section className="absolute inset-y-3 left-1/2 flex w-[min(720px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl bg-neutral-900/95 pt-2.5 shadow-2xl ring-1 ring-white/10 backdrop-blur-md">
            {children}
          </section>
        </div>,
        document.body,
      )}
    </>
  );
}

/** Esc dentro del campo del chat sigue hasta la ventana (reduce el chat o lo cierra); las demás teclas no mueven la cámara. */
export const teclasDelCampo = (e: KeyboardEvent) => { if (e.key !== 'Escape') e.stopPropagation(); };
