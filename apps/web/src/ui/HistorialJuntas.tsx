// Historial de juntas (sección "Historial de juntas"): con un clic en la figura de Johan, su panel
// lista las juntas de la más reciente a la más antigua (fecha y hora, tema, duración y
// participantes con el color de su área). Un clic en una abre su detalle: participantes, resumen
// y conversación completa. Solo lee lo guardado; abrirlo no llama a la IA. Si una junta quedó sin
// resumen, "Generar resumen" lo pide a mano (nunca se reintenta solo). Cada junta tiene un menú ⋯
// (también con clic derecho) para eliminarla, con confirmación.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, CircleDashed, ListTodo, Loader2, MessagesSquare, MoreHorizontal, Pencil, Sparkles, Trash2, Users } from 'lucide-react';
import type { Junta, JuntaEnHistorial } from '@jt/shared';
import { hora } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { cargarHistorialJuntas, cargarJunta, eliminarJunta, generarResumenJunta } from '@/net/api';
import { DEMOSTRACION } from '@/net/modo';
import { Avatar } from './Avatar';
import { EtiquetaArea } from './DecisionCards';
import { SIN_SERVIDOR, useSinServidor } from './conexion';
import { fechaCorta } from './formato';
import { TextoConPropuestas } from './chatComun';

const duracion = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);

/** Círculos con la figura de cada participante, en el color de su área. */
function Participantes({ ids, tam = 22 }: { ids: string[]; tam?: number }) {
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  return (
    <div className="flex flex-wrap gap-1">
      {ids.map((id) => {
        const p = personajes[id];
        if (!p) return null;
        const color = areas.find((a) => a.id === p.areaId)?.color ?? '#999';
        return (
          <span key={id} title={p.nombre} className="rounded-md ring-2" style={{ '--tw-ring-color': color } as CSSProperties}>
            <Avatar a={p.apariencia} tam={tam} />
          </span>
        );
      })}
    </div>
  );
}

const ESTADO_RESUMEN: Record<NonNullable<JuntaEnHistorial['resumenEstado']>, { texto: string; clase: string }> = {
  generando: { texto: 'Resumiendo…', clase: 'text-sky-300' },
  listo: { texto: 'Con resumen', clase: 'text-emerald-300' },
  no_disponible: { texto: 'Sin resumen', clase: 'text-neutral-500' },
};

/** Menú de una junta (botón ⋯ o clic derecho), fijo donde se abrió. */
function MenuJunta({ x, y, cerrar, alEliminar }: { x: number; y: number; cerrar: () => void; alEliminar: () => void }) {
  return createPortal(
    <div className="dark fixed inset-0 z-[70] font-sans" onClick={cerrar} onContextMenu={(e) => { e.preventDefault(); cerrar(); }}>
      <div role="menu" className="fixed w-[150px] rounded-lg bg-neutral-900/95 p-1 text-[12px] text-neutral-100 shadow-2xl ring-1 ring-white/10 backdrop-blur-md"
        style={{ top: Math.min(y, window.innerHeight - 50), left: Math.min(x, window.innerWidth - 160) }} onClick={(e) => e.stopPropagation()}>
        <button role="menuitem" autoFocus onClick={() => { cerrar(); alEliminar(); }}
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-red-300 hover:bg-red-500/15">
          <Trash2 className="size-3.5" /> Eliminar
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** Confirmación: tema, fecha y qué se borra. */
function ConfirmarEliminar({ j, cerrar }: { j: JuntaEnHistorial | null; cerrar: () => void }) {
  const [borrando, setBorrando] = useState(false);
  const sinServidor = useSinServidor();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setError(null); }, [j]);
  const eliminar = async () => {
    if (!j) return;
    setBorrando(true);
    const e = await eliminarJunta(j.id);
    setBorrando(false);
    if (e) { setError(e); return; }
    if (useUi.getState().juntaAbierta === j.id) useUi.getState().abrirJunta(null);
    cerrar();
  };
  return (
    <Dialog open={!!j} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()}
        className="dark max-w-[440px] border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[440px]">
        {j && (
          <>
            <DialogHeader>
              <DialogTitle className="text-[15px]">¿Eliminar la junta «{j.tema ?? 'sin tema'}»?</DialogTitle>
              <DialogDescription className="text-neutral-400">{fechaCorta(j.inicio)} · {hora(j.inicio)}</DialogDescription>
            </DialogHeader>
            <p className="text-[13px] leading-relaxed text-neutral-200">
              Se borran la junta, sus mensajes, su resumen y las memorias que dejó en los participantes. No se puede deshacer.
            </p>
            {error && <p className="text-[12px] text-amber-300">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" className="text-neutral-200 ring-1 ring-white/15 hover:bg-white/10 hover:text-white" onClick={cerrar}>Cancelar</Button>
              <Button size="sm" className="bg-red-500/90 font-semibold text-white hover:bg-red-500" disabled={borrando || sinServidor}
                title={sinServidor ? SIN_SERVIDOR : undefined} onClick={() => void eliminar()}>
                <Trash2 /> {borrando ? 'Eliminando…' : 'Eliminar'}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** La lista del panel de Johan. Se vuelve a leer cuando termina, cambia o se elimina una junta. */
export function HistorialJuntas() {
  const version = useMundo((s) => s.juntasTerminadas);
  const [juntas, setJuntas] = useState<JuntaEnHistorial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ j: JuntaEnHistorial; x: number; y: number } | null>(null);
  const [aEliminar, setAEliminar] = useState<JuntaEnHistorial | null>(null);
  useEffect(() => {
    let vigente = true;
    void cargarHistorialJuntas().then((r) => {
      if (!vigente) return;
      if (r.ok) { setJuntas(r.datos); setError(null); } else setError(r.error);
    });
    return () => { vigente = false; };
  }, [version]);

  return (
    <div className="mt-2 flex min-h-0 flex-1 flex-col">
      <h3 className="mb-1 flex shrink-0 items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-neutral-400 uppercase">
        <MessagesSquare className="size-3" /> Historial de juntas
      </h3>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {juntas?.map((j) => (
          <div key={j.id} className="relative" onContextMenu={(e) => { e.preventDefault(); setMenu({ j, x: e.clientX, y: e.clientY }); }}>
            <button onClick={() => useUi.getState().abrirJunta(j.id)}
              className="w-full rounded-lg bg-white/5 px-2.5 py-2 text-left ring-1 ring-white/8 hover:bg-white/10">
              <div className="flex items-center gap-2 pr-6 text-[10.5px] text-neutral-400">
                <span>{fechaCorta(j.inicio)} · {hora(j.inicio)}</span>
                <span>· {duracion(j.duracionMin)}</span>
                {j.resumenEstado && <span className={cn('ml-auto font-semibold', ESTADO_RESUMEN[j.resumenEstado].clase)}>{ESTADO_RESUMEN[j.resumenEstado].texto}</span>}
              </div>
              <div className="mt-0.5 truncate text-[12.5px] font-semibold text-neutral-100">{j.tema ?? 'Junta sin tema'}</div>
              <div className="mt-1.5"><Participantes ids={j.participantes} /></div>
            </button>
            <button aria-label="Opciones de la junta" title="Opciones"
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ j, x: r.right - 150, y: r.bottom + 4 }); }}
              className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-md text-neutral-400 hover:bg-white/10 hover:text-white">
              <MoreHorizontal className="size-4" />
            </button>
          </div>
        ))}
        {juntas && !juntas.length && <p className="py-3 text-center text-[11.5px] text-neutral-500">Todavía no hay juntas terminadas.</p>}
        {!juntas && !error && <p className="py-3 text-center text-[11.5px] text-neutral-500">Cargando…</p>}
        {error && <p className="py-2 text-[11.5px] text-amber-300">{error}</p>}
      </div>
      {menu && <MenuJunta x={menu.x} y={menu.y} cerrar={() => setMenu(null)} alEliminar={() => setAEliminar(menu.j)} />}
      <ConfirmarEliminar j={aEliminar} cerrar={() => setAEliminar(null)} />
    </div>
  );
}

function Seccion({ icono, titulo, children }: { icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">{icono}{titulo}</h3>
      {children}
    </section>
  );
}

const Lista = ({ items, vacio }: { items: string[]; vacio: string }) => (
  items.length
    ? <ul className="list-disc space-y-0.5 pl-5 text-[13.5px] leading-relaxed text-neutral-100">{items.map((x) => <li key={x}>{x}</li>)}</ul>
    : <p className="text-[12.5px] text-neutral-500">{vacio}</p>
);

/** Detalle de una junta: participantes con su área, el resumen y la conversación completa. */
export function JuntaDialog() {
  const id = useUi((s) => s.juntaAbierta);
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  // Si el resumen llega con el detalle abierto, se vuelve a leer.
  const actualizada = useMundo((s) => s.juntasTerminadas.find((j) => j.id === id));
  const [junta, setJunta] = useState<Junta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const sinServidor = useSinServidor();
  useEffect(() => {
    if (!id) { setJunta(null); setError(null); return; }
    let vigente = true;
    void cargarJunta(id).then((r) => {
      if (!vigente) return;
      if (r.ok) { setJunta(r.datos); setError(null); } else setError(r.error);
    });
    return () => { vigente = false; };
  }, [id, actualizada]);
  const cerrar = () => useUi.getState().abrirJunta(null);
  const generar = async () => {
    if (!junta) return;
    setPidiendo(true);
    setError(await generarResumenJunta(junta.id));
    // Al aceptar el pedido llega la junta "generando" por WebSocket y el detalle se vuelve a leer.
    setPidiendo(false);
  };
  const hablaron = !!junta?.mensajes.some((m) => m.rol === 'coordinador');
  const colorDe = (pid?: string) => areas.find((a) => a.id === personajes[pid ?? '']?.areaId)?.color ?? '#999';
  const r = junta?.resumen;
  const minutos = junta?.fin ? Math.round((Date.parse(junta.fin + 'Z') - Date.parse(junta.inicio + 'Z')) / 60_000) : 0;

  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()}
        className="dark max-w-[760px] border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[760px]">
        <DialogHeader>
          <div className="text-[11px] text-neutral-400">
            {junta ? `${fechaCorta(junta.inicio)} · ${hora(junta.inicio)}${junta.fin ? ` a ${hora(junta.fin)} · ${duracion(minutos)}` : ''}` : ' '}
          </div>
          <DialogTitle className="text-[16px]">{junta ? junta.tema ?? r?.tema ?? 'Junta sin tema' : 'Junta'}</DialogTitle>
          <DialogDescription className="text-neutral-400">
            Resumen y conversación guardados al terminar la junta. Abrirlos no gasta tu plan.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-[12.5px] text-amber-300">{error}</p>}
        {junta && (
          <div className="max-h-[66vh] space-y-4 overflow-y-auto pr-1">
            <Seccion icono={<Users className="size-3.5" />} titulo="Participantes">
              <div className="flex flex-wrap gap-2">
                {junta.participantes.map((pid) => {
                  const p = personajes[pid];
                  if (!p) return null;
                  return (
                    <div key={pid} className="flex items-center gap-2 rounded-lg bg-white/5 py-1 pr-2.5 pl-1 ring-1 ring-white/8">
                      <Avatar a={p.apariencia} tam={28} />
                      <div>
                        <div className="text-[12.5px] font-semibold">{p.nombre}</div>
                        <EtiquetaArea areaId={p.areaId} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Seccion>

            {r ? (
              <>
                <Seccion icono={<MessagesSquare className="size-3.5" />} titulo="Lo que aportó cada área">
                  <div className="space-y-1.5">
                    {r.aportes.map((a) => (
                      <div key={a.areaId} className="flex items-start gap-2 text-[13.5px] leading-relaxed text-neutral-100">
                        <span className="mt-0.5 shrink-0"><EtiquetaArea areaId={a.areaId} /></span>
                        <span>{a.aporte}</span>
                      </div>
                    ))}
                  </div>
                </Seccion>
                <Seccion icono={<CheckCircle2 className="size-3.5" />} titulo="Acuerdos">
                  <Lista items={r.acuerdos} vacio="No hubo acuerdos." />
                </Seccion>
                <Seccion icono={<ListTodo className="size-3.5" />} titulo="Decisiones pendientes">
                  <Lista items={r.pendientes} vacio="No quedaron decisiones pendientes." />
                </Seccion>
                {r.supuestos && r.supuestos.length > 0 && (
                  <Seccion icono={<ListTodo className="size-3.5" />} titulo="Supuestos usados">
                    <Lista items={r.supuestos.map((s) => `${personajes[s.autorId]?.nombre ?? s.autorId}: ${s.texto}`)} vacio="" />
                  </Seccion>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-white/5 px-2.5 py-1.5 text-[12.5px] text-neutral-300 ring-1 ring-white/10">
                {junta.resumenEstado === 'generando'
                  ? <span className="flex items-center gap-1.5"><Loader2 className="size-3.5 animate-spin" /> Haiku está generando el resumen…</span>
                  : <span className="flex min-w-0 flex-1 items-center gap-1.5"><CircleDashed className="size-3.5 shrink-0" /> {junta.resumenMotivo ?? 'Esta junta no tiene resumen.'}</span>}
                {junta.resumenEstado !== 'generando' && hablaron && (
                  <Button size="sm" className="ml-auto h-7 bg-white text-[11.5px] font-semibold text-neutral-900 hover:bg-white/90"
                    disabled={pidiendo || DEMOSTRACION || sinServidor} onClick={() => void generar()}
                    title={DEMOSTRACION ? 'En la Demostración no se generan resúmenes' : sinServidor ? SIN_SERVIDOR : 'Una llamada con Haiku 5.5 (esfuerzo bajo); cuenta en el uso del plan'}>
                    <Sparkles /> {pidiendo ? 'Pidiendo…' : 'Generar resumen'}
                  </Button>
                )}
              </div>
            )}

            {junta.correcciones && junta.correcciones.length > 0 && (
              <Seccion icono={<Pencil className="size-3.5" />} titulo="Supuestos corregidos por Johan">
                <div className="space-y-1.5">
                  {junta.correcciones.map((c, k) => (
                    <div key={k} className="text-[13px] leading-relaxed">
                      <span className="font-semibold" style={{ color: colorDe(c.autorId) }}>{personajes[c.autorId]?.nombre ?? c.autorId}:</span>{' '}
                      <span className="text-neutral-400 line-through">{c.supuesto}</span>{' '}
                      <span className="font-semibold text-emerald-200">→ {c.correccion}</span>
                      <span className="ml-1.5 text-[10.5px] text-neutral-500">{fechaCorta(c.fecha)} · {hora(c.fecha)}</span>
                    </div>
                  ))}
                </div>
              </Seccion>
            )}
            <Seccion icono={<MessagesSquare className="size-3.5" />} titulo="Conversación completa">
              <div className="space-y-2.5">
                {junta.mensajes.map((m, i) => {
                  const deJohan = m.rol === 'gerente';
                  return (
                    <div key={i} className="text-[13.5px] leading-relaxed">
                      <span className="font-semibold" style={{ color: deJohan ? '#E0B43C' : colorDe(m.autorId) }}>
                        {deJohan ? 'Johan' : personajes[m.autorId ?? '']?.nombre ?? m.autorId}
                      </span>
                      {m.paraId && <>
                        <span className="mx-1 text-neutral-500">→</span>
                        <span className="font-semibold" style={{ color: colorDe(m.paraId) }}>{personajes[m.paraId]?.nombre ?? m.paraId}</span>
                      </>}
                      <span className="ml-1.5 text-[10.5px] text-neutral-500">{hora(m.fecha)}</span>
                      <p className="whitespace-pre-wrap text-neutral-100"><TextoConPropuestas texto={m.texto} /></p>
                    </div>
                  );
                })}
                {!junta.mensajes.length && <p className="text-[12.5px] text-neutral-500">Nadie escribió en esta junta.</p>}
              </div>
            </Seccion>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
