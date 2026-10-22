// "Junta en curso": participantes, tema y chat grupal. Con el servidor cada participante responde
// en su turno, desde su área y por partes; al terminar, Juan resume las conclusiones. En la
// Demostración las respuestas son de ejemplo.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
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

export function MeetingPanel() {
  const junta = useMundo((s) => s.junta);
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  const enSala = useVisual((s) => s.enSala);
  const respondiendo = useUi((s) => !!s.escribiendo.junta);
  const aviso = useUi((s) => s.avisoChat.junta);
  const [texto, setTexto] = useState('');
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }); }, [junta?.mensajes]);
  if (!junta || junta.estado === 'terminada') return null;

  const todos = ['johan', ...junta.participantes];
  const sentados = todos.filter((id) => enSala[id]).length;
  const colorDe = (id: string) => areas.find((a) => a.id === personajes[id]?.areaId)?.color ?? '#999';
  const enviar = () => {
    if (!texto.trim()) return;
    void enviarMensajeJunta(texto);
    setTexto('');
  };

  return (
    <Panel titulo={junta.estado === 'convocando' ? `Convocando junta · ${sentados} de ${todos.length} en la sala` : 'Junta en curso'}
      className="min-h-[260px] flex-[1.6]"
      extra={<span className="text-[10px] text-neutral-500">desde {hora(junta.inicio)}</span>}>
      <div className="px-3 pb-2">
        <div className="text-[12.5px] font-semibold">{junta.tema ?? 'Junta sin tema'}</div>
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
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto border-t border-white/8 px-3 py-2">
        {junta.mensajes.map((m, i) => {
          const autor = personajes[m.autorId ?? 'johan'];
          const esJohan = m.rol === 'gerente';
          return (
            <div key={i} className={cn('flex flex-col', esJohan ? 'items-end' : 'items-start')}>
              {!esJohan && <span className="mb-0.5 text-[10px] font-semibold" style={{ color: colorDe(autor?.id ?? '') }}>{autor?.nombre}</span>}
              <div className={cn('max-w-[88%] rounded-2xl px-2.5 py-1.5 text-[12px] leading-snug',
                esJohan ? 'rounded-br-sm bg-[#E0B43C] text-neutral-900' : 'rounded-bl-sm bg-white/10 text-neutral-100')}>
                {m.texto || '…'}
              </div>
            </div>
          );
        })}
        {!junta.mensajes.length && (
          <p className="py-3 text-center text-[11.5px] text-neutral-500">
            {junta.estado === 'convocando' ? 'Esperando a que todos lleguen a la sala…' : 'Plantea el tema y cada coordinador responderá en su turno.'}
          </p>
        )}
        {aviso && !respondiendo && <p className="rounded-md bg-amber-500/10 px-2 py-1 text-[11px] leading-snug text-amber-200 ring-1 ring-amber-400/30">{aviso}</p>}
        <div ref={fin} />
      </div>
      <form className="flex gap-1.5 border-t border-white/8 p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <Input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
          disabled={!!faseDe('juntaChat')} placeholder={faseDe('juntaChat') ? `El chat de la junta se conecta en la fase ${faseDe('juntaChat')}` : 'Mensaje para la junta…'} className="h-8 border-white/10 bg-white/5 text-[12px] text-neutral-100 placeholder:text-neutral-500" />
        <Button type="submit" size="icon" className="bg-white text-neutral-900 hover:bg-white/90" disabled={!texto.trim() || respondiendo} aria-label="Enviar">
          <Send />
        </Button>
      </form>
      <div className="px-2 pb-2">
        <Button size="sm" className="h-8 w-full bg-red-500/85 text-[12px] font-semibold text-white hover:bg-red-500" onClick={terminarJunta}>
          <DoorOpen /> Terminar junta
        </Button>
      </div>
    </Panel>
  );
}
