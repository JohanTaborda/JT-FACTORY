// Brief de Juan de una petición: carril, área, motivo, ruta (base, agregado o quitado),
// supuestos, preguntas y el brief completo con sus etiquetas XML. Si Johan activó "Revisar
// brief antes de enviar", el brief se puede editar antes de que llegue al área.
import { useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, FileCode2, ListChecks, Loader2, MessageCircleQuestion, Route, Send } from 'lucide-react';
import type { Brief, Corrida, Peticion } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { accionDePaso, carrilPorId, pasoDe, pasoPorId } from '@/carriles';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { enviarBriefRevisado, responderPreguntas, seguirConSupuestos } from '@/net/api';
import { DEMOSTRACION } from '@/net/modo';
import { EtiquetaArea } from './DecisionCards';

const ESTADO: Record<Brief['estado'], { texto: string; clase: string }> = {
  borrador: { texto: 'Borrador', clase: 'bg-white/10 text-neutral-200' },
  esperando_respuestas: { texto: 'Espera tus respuestas', clase: 'bg-amber-400 text-neutral-900' },
  en_revision: { texto: 'En revisión', clase: 'bg-sky-500 text-white' },
  enviado: { texto: 'Enviado al área', clase: 'bg-emerald-500 text-white' },
};

const ORIGEN: Record<Brief['ruta'][number]['origen'], string> = {
  base: 'bg-white/8 text-neutral-300 ring-white/15',
  agregado: 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40',
  quitado: 'bg-red-500/15 text-red-300 ring-red-400/40 line-through',
};

function Seccion({ icono, titulo, children }: { icono: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">{icono}{titulo}</h3>
      {children}
    </section>
  );
}

/** Dónde va la corrida después del brief, en una frase (paso, quién lo trabaja o qué espera). */
function estadoDeCorrida(c: Corrida, peticiones: Peticion[], personajes: Record<string, { nombre: string }>): string {
  if (c.estado === 'terminada') return 'La corrida terminó: su PR se fusionó.';
  if (c.estado === 'cancelada') return 'La corrida se canceló.';
  if (c.estado === 'fallida') return `La corrida falló: ${c.error ?? 'sin detalle'}.`;
  if (c.prUrl && c.estado === 'esperando_aprobacion' && !c.error) return `El PR #${c.prNumero ?? ''} espera tu revisión.`;
  if (c.estado === 'esperando_aprobacion' && !c.error && pasoDe(c, peticiones)?.id.endsWith('-aprob-spec')) return 'La spec y el diseño esperan tu aprobación en la bandeja.';
  if (c.estado === 'esperando_aprobacion') return 'La corrida se detuvo y espera tu decisión en la bandeja.';
  const paso = pasoDe(c, peticiones);
  if (!paso) return '';
  const agente = /-(impl|fix)$/.test(paso.id) && c.especialista ? c.especialista : paso.agenteId;
  const quien = `${personajes[agente]?.nombre ?? agente} ${accionDePaso(paso.id)}`;
  return c.estado === 'en_curso' ? `Ahora: ${quien}.` : `Sigue: ${quien}${c.motivoEspera ? ` (${c.motivoEspera})` : ''}.`;
}

export function BriefDialog() {
  const id = useUi((s) => s.briefAbierto);
  const peticion = useMundo((s) => s.peticiones.find((p) => p.id === id));
  const personajes = useMundo((s) => s.personajes);
  const brief = peticion?.brief;
  const areaNombre = useMundo((s) => s.areas.find((a) => a.id === peticion?.areaDestinoId)?.nombre ?? '');
  const [respuestas, setRespuestas] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const corrida = useMundo((s) => s.corridas.find((c) => c.peticionId === id));
  const peticiones = useMundo((s) => s.peticiones);
  // Pasos opcionales del carril que Johan puede marcar antes de enviar (los de la ruta, marcados).
  const opcionales = brief && !DEMOSTRACION && carrilPorId[brief.carrilId]?.pasosOpcionales
    ? carrilPorId[brief.carrilId].pasos.filter((p) => !p.obligatorio && p.activo !== false) : [];
  const enRuta = (b: Brief) => b.ruta.filter((r) => r.origen !== 'quitado').map((r) => r.pasoId);
  const [marcados, setMarcados] = useState<string[]>([]);
  const editable = brief?.estado === 'esperando_respuestas' || brief?.estado === 'en_revision';

  // Al abrir otra petición, o cuando llega el brief que Juan estaba armando.
  useEffect(() => {
    setRespuestas(brief?.preguntas.map(() => '') ?? []);
    setPrompt(brief?.prompt ?? '');
    setMarcados(brief ? enRuta(brief).filter((p) => opcionales.some((o) => o.id === p)) : []);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!brief, brief?.version]);

  /** Lo que Johan marcó, solo si cambió algo respecto de la ruta de Juan. */
  const elegidos = (): string[] | undefined => {
    if (!brief || !opcionales.length) return undefined;
    const antes = enRuta(brief).filter((p) => opcionales.some((o) => o.id === p)).sort().join();
    return [...marcados].sort().join() === antes ? undefined : marcados;
  };

  /** Una acción del brief: el cambio llega por WebSocket; si falla, se muestra el motivo. */
  const accion = async (hacer: () => Promise<string | null>) => {
    setEnviando(true);
    setError(null);
    setError(await hacer());
    setEnviando(false);
  };

  const cerrar = () => useUi.getState().abrirBrief(null);

  return (
    <Dialog open={!!peticion} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()}
        className="dark flex max-h-[90dvh] max-w-[760px] flex-col border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[760px]">
        {peticion && !brief && (
          <>
            <DialogHeader>
              <DialogTitle className="line-clamp-2 text-[16px]" title={peticion.texto}>Brief de Juan: «{peticion.texto}»</DialogTitle>
              <DialogDescription className="text-neutral-400">
                {corrida?.estado === 'fallida' ? `No se pudo armar el brief: ${corrida.error ?? 'Juan no respondió.'}`
                  : corrida?.estado === 'en_curso' ? 'Juan está leyendo la petición y el repositorio para armar el brief.'
                  : corrida?.motivoEspera ?? 'La petición espera en la cola para que Juan arme el brief.'}
              </DialogDescription>
            </DialogHeader>
            {corrida?.estado === 'en_curso' && (
              <div className="flex items-center gap-2 text-[12px] text-neutral-300"><Loader2 className="size-4 animate-spin" /> Armando el brief… puedes cerrar esta ventana: te avisa en la bandeja si tiene preguntas.</div>
            )}
            {corrida?.error && corrida.estado !== 'fallida' && <p className="text-[11.5px] text-amber-200">Último intento: {corrida.error}</p>}
            <div className="flex justify-end border-t border-white/10 pt-3">
              <Button variant="ghost" className="text-neutral-400 hover:bg-white/10 hover:text-white" onClick={cerrar}>Cerrar</Button>
            </div>
          </>
        )}
        {peticion && brief && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-white/10 px-1.5 py-px text-[10px] font-bold tracking-wide uppercase">{carrilPorId[brief.carrilId].nombre}</span>
                <EtiquetaArea areaId={brief.areaId} />
                <span className={cn('rounded-full px-2 py-px text-[10px] font-bold', ESTADO[brief.estado].clase)}>{ESTADO[brief.estado].texto}</span>
                <span className="text-[10px] text-neutral-500">v{brief.version} · {peticion.id}</span>
              </div>
              <DialogTitle className="line-clamp-2 text-[16px]" title={peticion.texto}>Brief de Juan: «{peticion.texto}»</DialogTitle>
              <DialogDescription className="text-neutral-400">
                {brief.motivo}
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
              {peticion.texto.length > 160 && (
                <details className="rounded-md bg-white/4 px-2.5 py-1.5 ring-1 ring-white/10">
                  <summary className="cursor-pointer text-[11.5px] font-semibold text-neutral-300">Tu pedido completo</summary>
                  <p className="mt-1.5 text-[12px] leading-relaxed whitespace-pre-wrap text-neutral-200">{peticion.texto}</p>
                </details>
              )}
              {DEMOSTRACION && (
                <p className="rounded-md bg-amber-400/10 px-2.5 py-1.5 text-[11.5px] text-amber-100 ring-1 ring-amber-300/25">
                  Brief de ejemplo (Delta Airlines) del modo Demostración. Tu petición va por el carril{' '}
                  <b>{carrilPorId[peticion.carrilId].nombre}</b> a <b>{areaNombre}</b>.
                </p>
              )}
              {(peticion.repo || peticion.archivos.length > 0) && (
                <p className="text-[11.5px] text-neutral-400">
                  Material: {[peticion.repo && `repositorio ${peticion.repo}`, ...peticion.archivos.map((a) => a.nombre)].filter(Boolean).join(' · ')}
                </p>
              )}

              <Seccion icono={<Route className="size-3.5" />} titulo="Ruta">
                <ol className="space-y-1">
                  {brief.ruta.map((r, i) => {
                    const paso = pasoPorId[r.pasoId];
                    const agente = paso ? personajes[paso.agenteId]?.nombre ?? paso.agenteId : r.pasoId;
                    return (
                      <li key={r.pasoId} className="flex items-start gap-2 text-[12px]">
                        <span className="mt-px w-5 shrink-0 text-right font-mono text-[10.5px] text-neutral-500">{i + 1}.</span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold">{agente}</span>
                            <span className="text-neutral-300">{accionDePaso(r.pasoId)}</span>
                            {paso && <EtiquetaArea areaId={paso.areaId} corta />}
                            {paso?.requiereAprobacion && <span className="rounded bg-amber-400 px-1 py-px text-[9px] font-bold text-neutral-900">TU APROBACIÓN</span>}
                            <span className={cn('rounded px-1 py-px text-[9px] font-bold uppercase ring-1', ORIGEN[r.origen])}>{r.origen}</span>
                          </div>
                          {r.motivo && <div className="text-[11px] text-neutral-500">{r.motivo}</div>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {brief.avisosRuta?.length ? (
                  <ul className="mt-2 space-y-0.5 rounded-md bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-100 ring-1 ring-amber-300/25">
                    {brief.avisosRuta.map((a) => <li key={a}>{a}</li>)}
                  </ul>
                ) : null}
                {editable && opcionales.length > 0 && (
                  <div className="mt-2.5 rounded-md bg-white/4 p-2.5 ring-1 ring-white/10">
                    <div className="mb-1.5 text-[11px] text-neutral-400">
                      Pasos opcionales: marca los que quieres en la ruta. Los obligatorios no se pueden quitar. Se aplica al enviar.
                    </div>
                    <div className="space-y-1">
                      {opcionales.map((p) => (
                        <label key={p.id} className="flex cursor-pointer items-start gap-2 text-[12px]">
                          <input type="checkbox" className="mt-0.5 accent-emerald-500" checked={marcados.includes(p.id)}
                            onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, p.id] : m.filter((x) => x !== p.id)))} />
                          <span className="min-w-0">
                            <span className="font-semibold">{personajes[p.agenteId]?.nombre ?? p.agenteId}</span>{' '}
                            <span className="text-neutral-300">{accionDePaso(p.id)}</span>{' '}
                            <span className="text-[10px] text-neutral-500">({p.clase === 'consultivo' ? 'consultivo' : 'técnico'})</span>
                            {p.cuando && <span className="block text-[10.5px] text-neutral-500">{p.cuando.replace(/\s*\((técnico|consultivo)\)\s*$/, '')}</span>}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </Seccion>

              <Seccion icono={<ListChecks className="size-3.5" />} titulo="Supuestos">
                <ul className="list-disc space-y-0.5 pl-5 text-[12px] text-neutral-200">{brief.supuestos.map((s) => <li key={s}>{s}</li>)}</ul>
              </Seccion>

              <Seccion icono={<MessageCircleQuestion className="size-3.5" />} titulo="Preguntas de Juan">
                <div className="space-y-2">
                  {brief.preguntas.map((q, i) => (
                    <div key={q}>
                      <div className="text-[12px] text-neutral-100">{i + 1}. {q}</div>
                      {brief.estado === 'esperando_respuestas' ? (
                        <Input value={respuestas[i] ?? ''} onKeyDown={(e) => e.stopPropagation()}
                          onChange={(e) => setRespuestas((rs) => rs.map((r, j) => (j === i ? e.target.value : r)))}
                          placeholder="Tu respuesta (opcional)" className="mt-1 h-7 border-white/10 bg-white/5 text-[12px]" />
                      ) : brief.respuestas?.[i] ? (
                        <div className="mt-0.5 text-[11.5px] text-emerald-300">→ {brief.respuestas[i]}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </Seccion>

              <Seccion icono={<FileCode2 className="size-3.5" />} titulo="Brief completo">
                {brief.estado === 'en_revision' ? (
                  <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
                    className="h-[260px] resize-y border-white/10 bg-black/30 font-mono text-[11px] leading-relaxed text-neutral-200" />
                ) : (
                  <pre className="max-h-[260px] overflow-auto rounded-lg bg-black/30 p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-neutral-300">{brief.prompt}</pre>
                )}
              </Seccion>
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-3">
              {error && <span className="mr-auto text-[11.5px] text-red-300" role="alert">{error}</span>}
              {brief.estado === 'esperando_respuestas' && (
                <>
                  <Button variant="ghost" className="text-neutral-300 ring-1 ring-white/15 hover:bg-white/10 hover:text-white"
                    disabled={enviando} onClick={() => void accion(() => seguirConSupuestos(peticion.id, elegidos()))}>
                    Seguir con los supuestos
                  </Button>
                  <Button className="bg-emerald-500 text-white hover:bg-emerald-400" disabled={enviando || !respuestas.some((r) => r.trim())}
                    onClick={() => void accion(() => responderPreguntas(peticion.id, respuestas, elegidos()))}>
                    <Send /> Responder y enviar
                  </Button>
                </>
              )}
              {brief.estado === 'en_revision' && (
                <Button className="bg-emerald-500 text-white hover:bg-emerald-400" disabled={enviando || !prompt.trim()} onClick={() => void accion(() => enviarBriefRevisado(peticion.id, prompt, elegidos()))}>
                  <Send /> Enviar al área
                </Button>
              )}
              {brief.estado === 'enviado' && (
                <span className="flex items-center gap-1.5 text-[12px] text-emerald-300">
                  <CheckCircle2 className="size-4" /> Juan lo entregó al área.{!DEMOSTRACION && corrida && ` ${estadoDeCorrida(corrida, peticiones, personajes)}`}
                </span>
              )}
              {corrida?.spec && (
                <Button variant="ghost" className="text-sky-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-sky-200" onClick={() => useUi.getState().abrirDocumento(corrida.id)}>
                  <FileCode2 /> {corrida.carrilId === 'correccion' ? 'Ver error documentado' : 'Ver spec, diseño y plan'}
                </Button>
              )}
              <Button variant="ghost" className="text-neutral-400 hover:bg-white/10 hover:text-white" onClick={cerrar}>Cerrar</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
