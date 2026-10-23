// "Junta en curso": participantes, tema y chat grupal. Con el servidor cada participante responde
// en su turno, desde su área y por partes; al terminar no hay discurso de cierre: el resumen se
// genera en segundo plano y queda en el historial de juntas (clic en Johan). En la Demostración
// las respuestas son de ejemplo. El chat se lee como el de un personaje y también se expande.
// Después de cada ronda puede haber aclaraciones entre áreas ("Asley → Carolina"), con su interruptor.
import { useState, type CSSProperties } from 'react';
import { DoorOpen, Send } from 'lucide-react';
import { hora } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { useVisual } from '@/store/visual';
import { enviarMensajeJunta, terminarJunta } from '@/net/api';
import { faseDe } from '@/net/modo';
import { Avatar } from './Avatar';
import { Panel } from './Panel';
import { BotonExpandir, Burbuja, ChatExpandible, Escribiendo, teclasDelCampo, useScrollPegado } from './chatComun';

export function MeetingPanel() {
  const junta = useMundo((s) => s.junta);
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  const enSala = useVisual((s) => s.enSala);
  const respondiendo = useUi((s) => !!s.escribiendo.junta);
  const aviso = useUi((s) => s.avisoChat.junta);
  const escribiendo = useUi((s) => s.escribiendo);
  const expandido = useUi((s) => s.chatExpandido);
  const aclaraciones = useUi((s) => s.aclaracionesJunta);
  const revisando = useUi((s) => s.revisandoJunta);
  const [texto, setTexto] = useState('');
  const scroll = useScrollPegado();
  if (!junta || junta.estado === 'terminada') return null;

  const todos = ['johan', ...junta.participantes];
  const sentados = todos.filter((id) => enSala[id]).length;
  const colorDe = (id: string) => areas.find((a) => a.id === personajes[id]?.areaId)?.color ?? '#999';
  const enviar = () => {
    if (!texto.trim()) return;
    void enviarMensajeJunta(texto);
    setTexto('');
    scroll.pegar();
  };
  const ultimo = junta.mensajes.length - 1;
  // Responden en orden: quien sigue es el participante después de los que ya respondieron a Johan.
  const desdeJohan = junta.mensajes.slice(junta.mensajes.map((m) => m.rol).lastIndexOf('gerente') + 1);
  const siguiente: string | undefined = junta.participantes[desdeJohan.filter((m) => m.texto && !m.aclaracion).length];
  const ultimoMsj = junta.mensajes[ultimo];
  const conTexto = !!ultimoMsj && ultimoMsj.rol !== 'gerente' && !!ultimoMsj.texto && !!escribiendo[ultimoMsj.autorId ?? ''];
  // Quien escribe sin texto todavía: el turno abierto (también el de una aclaración) o el siguiente en orden.
  const vacio = ultimoMsj && ultimoMsj.rol !== 'gerente' && !ultimoMsj.texto ? ultimoMsj.autorId : undefined;
  const quienEscribe = vacio ?? (respondiendo && !conTexto && !revisando ? siguiente : undefined);
  const nombre = (id?: string) => personajes[id ?? '']?.nombre ?? id;

  return (
    <Panel titulo={junta.estado === 'convocando' ? `Convocando junta · ${sentados} de ${todos.length} en la sala` : 'Junta en curso'}
      className="min-h-[260px] flex-[1.6]"
      extra={<span className="flex items-center gap-1 text-[10px] text-neutral-500">desde {hora(junta.inicio)} <BotonExpandir /></span>}>
      <div className="px-3 pb-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{junta.tema ?? 'Junta sin tema'}</div>
          <button role="switch" aria-checked={aclaraciones} onClick={() => useUi.getState().setAclaracionesJunta(!aclaraciones)}
            title="Después de cada ronda, un participante puede preguntarle a otro algo crítico que dijo (máximo 2, sin repreguntas)"
            className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-neutral-300">
            Aclaraciones
            <span className={cn('relative h-4 w-7 rounded-full transition-colors', aclaraciones ? 'bg-emerald-500' : 'bg-white/20')}>
              <span className={cn('absolute top-0.5 size-3 rounded-full bg-white transition-all', aclaraciones ? 'left-3.5' : 'left-0.5')} />
            </span>
          </button>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {todos.map((id) => {
            const p = personajes[id];
            if (!p) return null;
            return (
              <button key={id} title={`${p.nombre} · ${enSala[id] ? 'en la sala' : 'en camino'}`}
                onClick={() => useUi.getState().seleccionarPersonaje(id)}
                className={cn('relative rounded-lg ring-2 transition-opacity', enSala[id] ? 'opacity-100' : 'opacity-50')}
                style={{ '--tw-ring-color': colorDe(id) } as CSSProperties}>
                <Avatar a={p.apariencia} tam={30} />
              </button>
            );
          })}
        </div>
      </div>
      <ChatExpandible>
        {expandido && (
          <div className="flex items-center gap-2 px-4 pb-2">
            <span className="text-[13.5px] font-semibold text-neutral-200">Junta · {junta.tema ?? 'sin tema'}</span>
            <span className="ml-auto"><BotonExpandir /></span>
          </div>
        )}
        <div ref={scroll.ref} className={cn('min-h-0 flex-1 overflow-y-auto border-t border-white/8 py-2', expandido ? 'px-5' : 'px-3')}>
          <div className="space-y-3">
            {junta.mensajes.map((m, i) => {
              const autor = personajes[m.autorId ?? 'johan'];
              const deJohan = m.rol === 'gerente';
              if (!deJohan && !m.texto) return null;        // su turno aún sin texto: se ve "está escribiendo…"
              return (
                <Burbuja key={i} deJohan={deJohan} texto={m.texto} vivo={!deJohan && i === ultimo && !!escribiendo[m.autorId ?? '']}
                  encabezado={!deJohan && (
                    <span className="mb-1 text-[11.5px] font-semibold">
                      <span style={{ color: colorDe(autor?.id ?? '') }}>{autor?.nombre}</span>
                      {m.paraId && <> <span className="text-neutral-500">→</span> <span style={{ color: colorDe(m.paraId) }}>{nombre(m.paraId)}</span></>}
                    </span>
                  )} />
              );
            })}
            {revisando && !quienEscribe && (
              <p className="flex items-center gap-2 text-[12.5px] text-neutral-400" role="status">
                <span className="size-1.5 animate-pulse rounded-full bg-neutral-400" />
                Las áreas revisan si hay algo crítico que aclarar…
              </p>
            )}
            {quienEscribe && <Escribiendo nombre={nombre(quienEscribe) ?? ''} color={colorDe(quienEscribe)} />}
            {!junta.mensajes.length && (
              <p className="py-3 text-center text-[12.5px] text-neutral-500">
                {junta.estado === 'convocando' ? 'Esperando a que todos lleguen a la sala…' : 'Plantea el tema y cada participante responderá en su turno.'}
              </p>
            )}
            {aviso && !respondiendo && <p className="rounded-md bg-amber-500/10 px-2.5 py-1.5 text-[12.5px] leading-snug text-amber-200 ring-1 ring-amber-400/30">{aviso}</p>}
          </div>
        </div>
        <form className="flex gap-1.5 border-t border-white/8 p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
          <Input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={teclasDelCampo}
            disabled={!!faseDe('juntaChat')} placeholder={faseDe('juntaChat') ? `El chat de la junta se conecta en la fase ${faseDe('juntaChat')}` : 'Mensaje para la junta…'}
            className={cn('border-white/10 bg-white/5 text-neutral-100 placeholder:text-neutral-500', expandido ? 'h-10 text-[14px]' : 'h-8 text-[12.5px]')} />
          <Button type="submit" size="icon" className="bg-white text-neutral-900 hover:bg-white/90" disabled={!texto.trim() || respondiendo} aria-label="Enviar">
            <Send />
          </Button>
        </form>
      </ChatExpandible>
      <div className="px-2 pb-2">
        <Button size="sm" className="h-8 w-full bg-red-500/85 text-[12px] font-semibold text-white hover:bg-red-500" onClick={terminarJunta}>
          <DoorOpen /> Terminar junta
        </Button>
      </div>
    </Panel>
  );
}
