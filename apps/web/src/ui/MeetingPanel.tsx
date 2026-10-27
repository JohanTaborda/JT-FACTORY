// "Junta en curso": participantes, tema y chat grupal. Con el servidor cada participante responde
// en su turno, desde su área y por partes; al terminar no hay discurso de cierre: el resumen se
// genera en segundo plano y queda en el historial de juntas (clic en Johan). En la Demostración
// las respuestas son de ejemplo. El chat se lee como el de un personaje y también se expande.
// Después de cada ronda puede haber aclaraciones entre áreas ("Asley → Carolina"), con su interruptor.
// Con "@Nombre" solo responden los mencionados; una "Pregunta para Johan" se responde con su botón.
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CornerDownRight, DoorOpen, Send, X } from 'lucide-react';
import { hora, preguntasDeJunta, turnosDe } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { useVisual } from '@/store/visual';
import { enviarMensajeJunta, terminarJunta } from '@/net/api';
import { faseDe } from '@/net/modo';
import { Avatar } from './Avatar';
import { SIN_SERVIDOR, useSinServidor } from './conexion';
import { Panel } from './Panel';
import { textoCorregir } from './formato';
import { BotonExpandir, Burbuja, ChatExpandible, Escribiendo, teclasDelCampo, useScrollPegado } from './chatComun';

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** El texto de Johan con sus "@Nombre" resaltados en el color del área. */
function ConMenciones({ texto, participantes, colorDe }: { texto: string; participantes: { id: string; nombre: string }[]; colorDe: (id: string) => string }) {
  const nombres = [...participantes].sort((a, b) => b.nombre.length - a.nombre.length);
  if (!nombres.length) return <>{texto}</>;
  const patron = new RegExp(`(^|[^\\p{L}\\p{N}_])@(${nombres.map((p) => escapar(p.nombre)).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  const partes: ReactNode[] = [];
  let desde = 0;
  for (const m of texto.matchAll(patron)) {
    const inicio = (m.index ?? 0) + m[1].length;
    const p = nombres.find((x) => normalizar(x.nombre) === normalizar(m[2]));
    partes.push(texto.slice(desde, inicio));
    partes.push(<span key={inicio} className="rounded bg-neutral-900/85 px-1 font-semibold" style={{ color: p ? colorDe(p.id) : undefined }}>@{m[2]}</span>);
    desde = inicio + m[2].length + 1;
  }
  partes.push(texto.slice(desde));
  return <>{partes}</>;
}

export function MeetingPanel() {
  const junta = useMundo((s) => s.junta);
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  const enSala = useVisual((s) => s.enSala);
  const respondiendo = useUi((s) => !!s.escribiendo.junta);
  const sinServidor = useSinServidor();
  const aviso = useUi((s) => s.avisoChat.junta);
  const escribiendo = useUi((s) => s.escribiendo);
  const expandido = useUi((s) => s.chatExpandido);
  const aclaraciones = useUi((s) => s.aclaracionesJunta);
  const revisando = useUi((s) => s.revisandoJunta);
  const [texto, setTexto] = useState('');
  const [respondeA, setRespondeA] = useState<number | null>(null);
  const [cursor, setCursor] = useState(0);
  const campo = useRef<HTMLInputElement>(null);
  const scroll = useScrollPegado();
  const participantes = useMemo(() => (junta?.participantes ?? []).map((id) => ({ id, nombre: personajes[id]?.nombre ?? id })), [junta?.participantes, personajes]);
  const preguntas = useMemo(() => preguntasDeJunta(junta?.mensajes ?? []), [junta?.mensajes]);
  if (!junta || junta.estado === 'terminada') return null;

  const todos = ['johan', ...junta.participantes];
  const sentados = todos.filter((id) => enSala[id]).length;
  const colorDe = (id: string) => areas.find((a) => a.id === personajes[id]?.areaId)?.color ?? '#999';
  const nombre = (id?: string) => personajes[id ?? '']?.nombre ?? id;

  // "@" + lo que va escrito: la lista de participantes de esta junta para elegir.
  const antes = texto.slice(0, cursor);
  const consulta = /(?:^|\s)@([\p{L} ]{0,24})$/u.exec(antes);
  const sugerencias = consulta ? participantes.filter((p) => normalizar(p.nombre).startsWith(normalizar(consulta[1]).trimStart())) : [];
  const elegir = (p: { nombre: string }) => {
    const inicio = antes.length - consulta![1].length - 1;
    const nuevo = `${texto.slice(0, inicio)}@${p.nombre} ${texto.slice(cursor)}`;
    setTexto(nuevo);
    const pos = inicio + p.nombre.length + 2;
    setCursor(pos);
    requestAnimationFrame(() => { campo.current?.focus(); campo.current?.setSelectionRange(pos, pos); });
  };
  const llenar = (t: string, indice: number | null = null) => {
    setTexto(t);
    setRespondeA(indice);
    setCursor(t.length);
    requestAnimationFrame(() => { campo.current?.focus(); campo.current?.setSelectionRange(t.length, t.length); });
  };
  const responder = (indice: number, autorId: string) => llenar(`@${nombre(autorId)} `, indice);
  const enviar = () => {
    if (!texto.trim() || sinServidor) return;
    void enviarMensajeJunta(texto, respondeA ?? undefined);
    setTexto('');
    setRespondeA(null);
    scroll.pegar();
  };

  const ultimo = junta.mensajes.length - 1;
  // Responden en orden (solo los mencionados, si los hay): quien sigue es el siguiente de esa lista.
  const iJohan = junta.mensajes.map((m) => m.rol).lastIndexOf('gerente');
  const turnos = turnosDe(junta.participantes, junta.mensajes[iJohan]?.menciones);
  const desdeJohan = junta.mensajes.slice(iJohan + 1);
  const siguiente: string | undefined = turnos[desdeJohan.filter((m) => m.texto && !m.aclaracion).length];
  const ultimoMsj = junta.mensajes[ultimo];
  const conTexto = !!ultimoMsj && ultimoMsj.rol !== 'gerente' && !!ultimoMsj.texto && !!escribiendo[ultimoMsj.autorId ?? ''];
  // Quien escribe sin texto todavía: el turno abierto (también el de una aclaración) o el siguiente en orden.
  const vacio = ultimoMsj && ultimoMsj.rol !== 'gerente' && !ultimoMsj.texto ? ultimoMsj.autorId : undefined;
  const quienEscribe = vacio ?? (respondiendo && !conTexto && !revisando ? siguiente : undefined);
  const pregunta = respondeA !== null ? preguntas.find((q) => q.indice === respondeA) : undefined;

  return (
    <Panel titulo={junta.estado === 'convocando' ? `Convocando junta · ${sentados} de ${todos.length} en la sala` : 'Junta en curso'}
      className="min-h-[260px] flex-[1.6]"
      extra={<span className="flex items-center gap-1 text-[10px] text-neutral-500">desde {hora(junta.inicio)} <BotonExpandir /></span>}>
      <div className="px-3 pb-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate text-[12.5px] font-semibold">{junta.tema ?? 'Junta sin tema'}</div>
          <button role="switch" aria-checked={aclaraciones} onClick={() => useUi.getState().setAclaracionesJunta(!aclaraciones)}
            title="Después de cada ronda, un participante puede preguntarle a otro algo crítico que dijo (máximo 2, sin repreguntas). Con @menciones no hay aclaraciones."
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
              const susPreguntas = preguntas.filter((q) => q.indice === i);
              const respondida = deJohan && m.respondeA !== undefined ? preguntas.find((q) => q.indice === m.respondeA) : undefined;
              return (
                <Burbuja key={i} deJohan={deJohan} texto={m.texto} vivo={!deJohan && i === ultimo && !!escribiendo[m.autorId ?? '']}
                  enJunta
                  preguntas={susPreguntas.map((q) => ({ estado: q.estado, motivo: q.motivo, alResponder: () => responder(i, q.autorId) }))}
                  alCorregir={deJohan || !m.autorId ? undefined : (s) => llenar(textoCorregir(nombre(m.autorId) ?? '', s))}
                  cuerpoJohan={deJohan ? <ConMenciones texto={m.texto} participantes={participantes} colorDe={colorDe} /> : undefined}
                  encabezado={deJohan ? (respondida && (
                    <span className="mb-1 flex items-center gap-1 text-[11px] text-neutral-400">
                      <CornerDownRight className="size-3" /> Responde a <span className="font-semibold" style={{ color: colorDe(respondida.autorId) }}>{nombre(respondida.autorId)}</span>
                    </span>
                  )) : (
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
                Revisando si hay aclaraciones…
              </p>
            )}
            {quienEscribe && <Escribiendo nombre={nombre(quienEscribe) ?? ''} color={colorDe(quienEscribe)} />}
            {!junta.mensajes.length && (
              <p className="py-3 text-center text-[12.5px] text-neutral-500">
                {junta.estado === 'convocando' ? 'Esperando a que todos lleguen a la sala…' : 'Plantea el tema y cada participante responderá en su turno. Con @Nombre le hablas solo a esa persona.'}
              </p>
            )}
            {aviso && !respondiendo && <p className="rounded-md bg-amber-500/10 px-2.5 py-1.5 text-[12.5px] leading-snug text-amber-200 ring-1 ring-amber-400/30">{aviso}</p>}
          </div>
        </div>
        {pregunta && (
          <div className="flex items-center gap-1.5 border-t border-white/8 px-3 pt-1.5 text-[11.5px] text-neutral-300">
            <CornerDownRight className="size-3.5 shrink-0 text-sky-300" />
            <span className="min-w-0 truncate">Respondes a <span className="font-semibold" style={{ color: colorDe(pregunta.autorId) }}>{nombre(pregunta.autorId)}</span>: «{pregunta.texto}»</span>
            <button className="ml-auto shrink-0 text-neutral-500 hover:text-white" aria-label="No responder esa pregunta" onClick={() => setRespondeA(null)}><X className="size-3.5" /></button>
          </div>
        )}
        <form className="relative flex gap-1.5 border-t border-white/8 p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
          {sugerencias.length > 0 && (
            <div role="listbox" className="absolute right-2 bottom-full left-2 mb-1 rounded-lg bg-neutral-900/95 p-1 shadow-2xl ring-1 ring-white/10 backdrop-blur-md">
              {sugerencias.map((p) => (
                <button key={p.id} type="button" role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); elegir(p); }}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] hover:bg-white/10">
                  {personajes[p.id] && <Avatar a={personajes[p.id].apariencia} tam={20} />}
                  <span className="font-semibold" style={{ color: colorDe(p.id) }}>{p.nombre}</span>
                  <span className="truncate text-[11px] text-neutral-500">{personajes[p.id]?.rol}</span>
                </button>
              ))}
            </div>
          )}
          <Input ref={campo} value={texto}
            onChange={(e) => { setTexto(e.target.value); setCursor(e.target.selectionStart ?? e.target.value.length); }}
            onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
            onKeyDown={(e) => {
              if (sugerencias.length && (e.key === 'Tab' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); elegir(sugerencias[0]); return; }
              teclasDelCampo(e);
            }}
            disabled={sinServidor || !!faseDe('juntaChat')}
            placeholder={faseDe('juntaChat') ? `El chat de la junta se conecta en la fase ${faseDe('juntaChat')}` : sinServidor ? SIN_SERVIDOR : 'Mensaje para la junta… (@ para mencionar)'}
            className={cn('border-white/10 bg-white/5 text-neutral-100 placeholder:text-neutral-500', expandido ? 'h-10 text-[14px]' : 'h-8 text-[12.5px]')} />
          <Button type="submit" size="icon" className="bg-white text-neutral-900 hover:bg-white/90" disabled={!texto.trim() || respondiendo || sinServidor} aria-label="Enviar">
            <Send />
          </Button>
        </form>
      </ChatExpandible>
      <div className="px-2 pb-2">
        <Button size="sm" className="h-8 w-full bg-red-500/85 text-[12px] font-semibold text-white hover:bg-red-500" onClick={terminarJunta}
          disabled={sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined}>
          <DoorOpen /> Terminar junta
        </Button>
      </div>
    </Panel>
  );
}
