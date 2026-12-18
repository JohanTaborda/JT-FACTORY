// Chat con un personaje dentro del panel del personaje seleccionado. Con el servidor responde
// Claude por partes (streaming), con su perfil, su memoria y el estado real de la fábrica; en la
// Demostración las respuestas son de ejemplo. El texto aparece por palabras a ritmo constante y el
// chat se puede expandir. Al salir del chat, la conversación queda como memoria.
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Send, Sparkles } from 'lucide-react';
import type { OpinionFormal } from '@jt/shared';
import { hora } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { enviarMensaje, pedirOpinion } from '@/net/api';
import { SIN_SERVIDOR, useSinServidor } from './conexion';
import { faseDe } from '@/net/modo';
import { BotonExpandir, Burbuja, ChatExpandible, Escribiendo, teclasDelCampo, useScrollPegado } from './chatComun';

const VEREDICTO: Record<OpinionFormal['veredicto'], string> = {
  buena: 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/40',
  dudosa: 'bg-amber-500/20 text-amber-200 ring-amber-400/40',
  mala: 'bg-red-500/20 text-red-300 ring-red-400/40',
};

export function TarjetaOpinion({ o, nombre }: { o: OpinionFormal; nombre: string }) {
  return (
    <div className="rounded-lg bg-white/5 p-3 text-[13.5px] leading-relaxed ring-1 ring-white/10">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-neutral-100">Opinión formal de {nombre}</span>
        <span className={cn('ml-auto rounded-full px-2 py-px text-[10.5px] font-bold uppercase ring-1', VEREDICTO[o.veredicto])}>{o.veredicto}</span>
      </div>
      {o.respuestaAlMatiz && (
        <p className="mt-2 rounded-md bg-sky-400/10 px-2 py-1.5 text-neutral-50 ring-1 ring-sky-300/30">{o.respuestaAlMatiz}</p>
      )}
      <p className="mt-2 text-[10.5px] font-semibold tracking-wide text-neutral-400 uppercase">Razones</p>
      <ul className="list-disc pl-4 text-neutral-200">{o.razones.map((r) => <li key={r}>{r}</li>)}</ul>
      <p className="mt-2 text-[10.5px] font-semibold tracking-wide text-neutral-400 uppercase">Riesgos</p>
      <ul className="list-disc pl-4 text-neutral-200">{o.riesgos.map((r) => <li key={r}>{r}</li>)}</ul>
      <p className="mt-2 text-neutral-100"><span className="font-semibold">Recomendación:</span> {o.recomendacion}</p>
      {o.supuestos && o.supuestos.length > 0 && (
        <div className="mt-2 rounded-md border border-dashed border-violet-300/40 px-2 py-1">
          <p className="text-[10.5px] font-semibold tracking-wide text-violet-300 uppercase">Se apoya en estos supuestos</p>
          <ul className="list-disc pl-4 text-violet-50">{o.supuestos.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** El chat con un coordinador. `completa` (celular): ocupa su pantalla, sin volver ni expandir, con controles grandes. */
/** En el celular el chat ya ocupa su pantalla: no se expande en un portal. */
const Marco = ({ completa, children }: { completa?: boolean; children: ReactNode }) =>
  completa ? <>{children}</> : <ChatExpandible>{children}</ChatExpandible>;

export function Chat({ coordinadorId, completa }: { coordinadorId: string; completa?: boolean }) {
  const c = useMundo((s) => s.personajes[coordinadorId]);
  const conversacion = useMundo((s) => s.conversaciones[coordinadorId]);
  const opiniones = useMundo((s) => s.opiniones[coordinadorId]);
  const escribiendo = useUi((s) => !!s.escribiendo[coordinadorId]);
  const opinando = useUi((s) => !!s.opinando[coordinadorId]);
  const aviso = useUi((s) => s.avisoChat[coordinadorId]);
  const expandido = useUi((s) => s.chatExpandido) || !!completa;
  const sinServidor = useSinServidor();
  const [texto, setTexto] = useState('');

  const scroll = useScrollPegado();

  // Mensajes y opiniones en orden de llegada.
  const items = useMemo(() => {
    const ms = (conversacion?.mensajes ?? []).map((m, i) => ({ tipo: 'm' as const, fecha: m.fecha, orden: i, m }));
    const os = (opiniones ?? []).map((o, i) => ({ tipo: 'o' as const, fecha: o.fecha, orden: 1000 + i, o: o.opinion }));
    return [...ms, ...os].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden);
  }, [conversacion, opiniones]);
  const ultimo = items.at(-1);
  // La respuesta en curso es el último mensaje del personaje mientras escribe (no una opinión, que llega entera).
  const enCurso = escribiendo && !opinando && ultimo?.tipo === 'm' && ultimo.m.rol !== 'gerente' ? ultimo : null;
  // Mientras no hay texto, en lugar de una burbuja vacía se ve "Mariana está escribiendo…".
  const esperando = escribiendo && (opinando || !enCurso || !enCurso.m.texto);

  const enviar = () => {
    if (!texto.trim() || sinServidor) return;
    void enviarMensaje(coordinadorId, texto);
    setTexto('');
    scroll.pegar();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Marco completa={completa}>
        <div className={cn('flex items-center gap-1 px-3 pb-1.5', completa && 'px-4 py-2')}>
          {!completa && <Button size="icon-xs" variant="ghost" className="text-neutral-400 hover:bg-white/10 hover:text-white" onClick={() => useUi.getState().setChat(false)} aria-label="Volver">
            <ArrowLeft />
          </Button>}
          {!completa && <span className={cn('font-semibold text-neutral-200', expandido ? 'text-[13.5px]' : 'text-[11.5px]')}>Chat con {c?.nombre}</span>}
          <Button size="xs" variant="ghost" className={cn('ml-auto text-[10.5px] text-neutral-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-white', completa && 'h-10 w-full px-3 text-[14px]')}
            disabled={escribiendo || sinServidor || !!faseDe('opinion')} title={sinServidor ? SIN_SERVIDOR : 'Evalúa lo que escribiste en el campo o, si está vacío, tu último mensaje'}
            onClick={() => { void pedirOpinion(coordinadorId, texto); setTexto(''); scroll.pegar(); }}>
            <Sparkles /> {completa ? 'Pedir opinión formal' : 'Opinión formal'}
          </Button>
          {!completa && <BotonExpandir />}
        </div>
        <div ref={scroll.ref} className={cn('min-h-0 flex-1 overflow-y-auto pb-2', expandido ? 'px-5' : 'px-3')}>
          <div className="space-y-3">
            {items.filter((it) => !(it === enCurso && !it.m.texto)).map((it) => it.tipo === 'o' ? (
              <TarjetaOpinion key={`o${it.orden}`} o={it.o} nombre={c?.nombre ?? ''} />
            ) : (
              <Burbuja key={`m${it.orden}`} deJohan={it.m.rol === 'gerente'} texto={it.m.texto}
                vivo={it === enCurso}
                pie={<span className="mt-1 text-[10.5px] text-neutral-500">{it.m.rol === 'gerente' ? 'Johan' : c?.nombre} · {hora(it.m.fecha)}</span>} />
            ))}
            {esperando && <Escribiendo nombre={c?.nombre ?? ''} />}
            {aviso && !escribiendo && <p className="rounded-md bg-amber-500/10 px-2.5 py-1.5 text-[12.5px] leading-snug text-amber-200 ring-1 ring-amber-400/30">{aviso}</p>}
            {!items.length && !escribiendo && <p className="py-4 text-center text-[12.5px] text-neutral-500">Escríbele a {c?.nombre}. Recordará la conversación.</p>}
          </div>
        </div>
        <form className={cn('flex gap-1.5 border-t border-white/8 p-2', completa && 'gap-2 px-3 pt-2.5 pb-[max(env(safe-area-inset-bottom),10px)]')} onSubmit={(e) => { e.preventDefault(); enviar(); }}>
          <Input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclasDelCampo}
            disabled={sinServidor || !!faseDe('chat')}
            placeholder={faseDe('chat') ? `El chat se conecta en la fase ${faseDe('chat')}` : sinServidor ? SIN_SERVIDOR : `Mensaje para ${c?.nombre}…`}
            className={cn('border-white/10 bg-white/5 text-neutral-100 placeholder:text-neutral-500', completa ? 'h-11' : expandido ? 'h-10 text-[14px]' : 'h-8 text-[12.5px]')} />
          <Button type="submit" size="icon" className={cn('bg-white text-neutral-900 hover:bg-white/90', completa && 'size-11')} disabled={!texto.trim() || escribiendo || sinServidor} aria-label="Enviar">
            <Send />
          </Button>
        </form>
      </Marco>
    </div>
  );
}
