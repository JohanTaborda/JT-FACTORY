// Columna izquierda: la bandeja de decisiones, en el orden de Juan (urgentes y críticas primero),
// y el Historial global. Cada tarjeta es de un tipo de la tabla "Qué llega" y sus botones ejecutan
// la acción real; las que llegan en una fase posterior se ven deshabilitadas con su fase. Las
// tarjetas se ven compactas; un clic despliega su detalle, y solo una puede estar desplegada a la vez.
import { useState, type MouseEvent, type ReactNode } from 'react';
import { ChevronRight, Pencil, X } from 'lucide-react';
import {
  AlertTriangle, Bug, ChevronDown, ExternalLink, FileCheck2, FileSearch, GitPullRequest, Megaphone, MessageCircleQuestion,
  MessagesSquare, MonitorPlay, RotateCcw, ScrollText, Send, Lightbulb,
} from 'lucide-react';
import type { Decision, TipoDecision } from '@jt/shared';
import { accionPendiente, haceCuanto, hora, opcionesDecision, temaReservado } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { carrilPorId, nombrePaso, numeroCorrida, pasoDe } from '@/carriles';
import { historialDecisiones, ordenarDecisiones, useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { useMovil } from '@/movil/estado';
import { corregirSupuestoTarjeta, pedirOpinionTarjeta, resolverDecision, revisarSupuestoTarjeta } from '@/net/api';
import { Input } from '@/components/ui/input';
import { TarjetaOpinion } from './Chat';
import { DEMOSTRACION, faseDe } from '@/net/modo';
import { Icono } from './Icono';
import { ICONO_AREA } from './iconos';
import { SIN_SERVIDOR, useSinServidor } from './conexion';
import { agruparPorDia, CI, ESTADO_DECISION, TIPO_DECISION } from './formato';
import { SeparadorDia } from './SeparadorDia';

const PRIORIDAD: Record<Decision['prioridad'], string> = {
  urgente: 'text-red-300 bg-red-500/15 ring-red-400/40',
  alta: 'text-orange-300 bg-orange-500/12 ring-orange-400/30',
  media: 'text-sky-300 bg-sky-500/10 ring-sky-400/25',
  baja: 'text-neutral-300 bg-white/5 ring-white/15',
};

const ICONO_TIPO: Record<TipoDecision, typeof Bug> = {
  preguntas_brief: ScrollText, aprobar_spec: FileCheck2, revisar_pr: GitPullRequest, hallazgo: Bug,
  aprobar_campana: Megaphone, reintentos_agotados: RotateCcw, propuesta: Lightbulb, alerta: AlertTriangle,
};

const SEVERIDAD = { critica: 'bg-red-500 text-white', alta: 'bg-orange-500 text-white', media: 'bg-sky-500 text-white', baja: 'bg-white/15 text-neutral-200' };

const PRINCIPAL = 'bg-emerald-500 text-white hover:bg-emerald-400';
const SECUNDARIO = 'bg-white/8 text-neutral-100 ring-1 ring-white/10 hover:bg-white/15';
const PELIGRO = 'bg-red-500/15 text-red-200 ring-1 ring-red-400/30 hover:bg-red-500/25';

/** Etiqueta del área con su color (tarjetas, actividad y pestañas). */
export function EtiquetaArea({ areaId, corta }: { areaId: Decision['areaOrigenId']; corta?: boolean }) {
  const area = useMundo((s) => s.areas.find((a) => a.id === areaId));
  if (!area) return null;
  const nombre = corta ? area.nombre.split(' ')[0] : area.nombre;
  return (
    <span className="inline-flex items-center gap-1 rounded px-1.5 py-px text-[9.5px] font-bold tracking-wide text-white uppercase" style={{ background: area.color }}>
      <Icono path={ICONO_AREA[area.id]} className="size-2.5" />
      {nombre}
    </span>
  );
}

const Linea = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('mt-1 text-[10.5px] leading-snug text-neutral-500', className)}>{children}</div>
);

/** Corrida a la que pertenece la decisión: número, carril y paso. */
function DeLaCorrida({ corridaId }: { corridaId: string }) {
  const c = useMundo((s) => s.corridas.find((x) => x.id === corridaId));
  const peticiones = useMundo((s) => s.peticiones);
  const maximo = useMundo((s) => s.alertas.reintentosMax);
  if (!c) return null;
  const paso = pasoDe(c, peticiones);
  return (
    <Linea>
      Corrida {numeroCorrida(c.id)} · {carrilPorId[c.carrilId].nombre}{paso ? ` · ${nombrePaso(paso.id)}` : ''}
      {c.intentosPaso > 0 && <span className="text-red-300"> · {c.intentosPaso} de {maximo} intentos fallidos</span>}
    </Linea>
  );
}

/** El PR de una tarjeta Revisar PR o de una alerta: repo, CI y cuánto lleva abierto. */
function DelPr({ url }: { url: string }) {
  const pr = useMundo((s) => s.prs.find((p) => p.url === url));
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md bg-white/5 px-2 py-1 ring-1 ring-white/8">
      <span className="min-w-0 truncate font-mono text-[10.5px] text-neutral-300">
        {pr ? `${pr.repo} #${pr.numero}` : url.replace('https://github.com/', '')}
      </span>
      {pr && <span className={cn('shrink-0 rounded px-1 py-px text-[9px] font-bold', CI[pr.ci].clase)}>{CI[pr.ci].texto}</span>}
      {pr && <span className="shrink-0 text-[10px] text-neutral-500">abierto {haceCuanto(pr.abierto)}</span>}
    </div>
  );
}

/** Hallazgo de Auditoría o de Sentry: traza, archivo y, si viene de Sentry, los usuarios de su issue. */
function DelHallazgo({ hallazgoId }: { hallazgoId: string }) {
  const h = useMundo((s) => s.hallazgos.find((x) => x.id === hallazgoId));
  // Los usuarios afectados salen del issue de Sentry, la misma fuente del contador.
  const issue = useMundo((s) => s.issues.find((i) => i.hallazgoId === hallazgoId));
  if (!h) return null;
  return (
    <>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-px text-[9.5px] font-semibold text-neutral-200">
          {h.origen === 'sentry' ? <Bug className="size-3" /> : <FileSearch className="size-3" />}
          {h.origen === 'sentry' ? 'Sentry' : 'Revisión de código'}
        </span>
        <span className={cn('rounded-full px-1.5 py-px text-[9px] font-bold capitalize', SEVERIDAD[h.severidad])}>{h.severidad}</span>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-neutral-400">{h.detalle}</p>
      <Linea className="font-mono">{h.repo}{h.archivo ? ` · ${h.archivo}${h.linea ? `:${h.linea}` : ''}` : ''}</Linea>
      {issue && (
        <div className="mt-0.5 text-[10.5px] font-semibold text-red-300">
          {issue.usuarios24h} usuarios afectados en 24 h · {issue.eventos24h} eventos · {issue.id}
        </div>
      )}
    </>
  );
}

/** Lista de una alerta (por ejemplo, los PRs estancados), cada elemento con su enlace. */
function Enlaces({ enlaces }: { enlaces: NonNullable<Decision['enlaces']> }) {
  return (
    <ul className="mt-1.5 space-y-1">
      {enlaces.map((e) => (
        <li key={e.url} className="flex items-center gap-2 rounded-md bg-white/5 px-2 py-1 ring-1 ring-white/8">
          <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-neutral-300" title={e.texto}>{e.texto}</span>
          <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-semibold text-sky-300 hover:text-sky-200">
            <ExternalLink className="size-3" /> {e.url.includes('github.com') ? 'Ver en GitHub' : 'Abrir'}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Cómo quedó una propuesta de la junta que Johan ya decidió. */
const DESENLACE_ITEM: Partial<Record<NonNullable<Decision['items']>[number]['estado'], string>> = {
  archivada: 'Archivada', aprobada: 'Aprobada', rechazada: 'Rechazada', peticion: 'Pasó a la petición',
};

/** Detalle de una corrida que agotó sus reintentos. */
/**
 * "Propuestas de la junta": cada propuesta (las parecidas ya fusionadas, con quién aportó cada matiz)
 * con sus botones, y las preguntas para Johan que quedaron sin responder.
 */
function PropuestasDeJunta({ d, resolver, pedirMotivo }: { d: Decision; resolver: (opcionId: string) => void; pedirMotivo: (opcionId: string) => void }) {
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  const colorDe = (id: string) => areas.find((a) => a.id === personajes[id]?.areaId)?.color ?? '#999';
  const nombre = (id: string) => personajes[id]?.nombre ?? id;
  const sinServidor = useSinServidor();
  // "Ver" desde el resultado de "Pedir que revise": la tarjeta va hasta la propuesta y la resalta un momento.
  const [resaltada, setResaltada] = useState<string | null>(null);
  const verPropuesta = (id: string) => {
    document.querySelector(`[data-propuesta="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setResaltada(id);
    setTimeout(() => setResaltada((x) => (x === id ? null : x)), 1800);
  };
  return (
    <div className="mt-1.5 space-y-1.5">
      {(d.items ?? []).map((i) => {
        const archivada = i.estado !== 'pendiente';
        // Solo se tacha lo que no sigue (rechazada o archivada); lo aprobado o pedido se atenúa.
        const tachada = i.estado === 'rechazada' || i.estado === 'archivada';
        const desenlace = DESENLACE_ITEM[i.estado];
        return (
          <div key={i.id} data-propuesta={i.id}
            className={cn('rounded-lg bg-amber-400/8 px-2 py-1.5 ring-1 ring-amber-300/25 transition-shadow duration-500', archivada && 'opacity-50',
              resaltada === i.id && 'ring-2 ring-emerald-300 shadow-[0_0_0_4px_rgba(110,231,183,0.25)]')}>
            <p className={cn('text-[11.5px] leading-snug text-amber-50', tachada && 'line-through')}>
              {i.texto}
              {i.actualizada && (
                <span title={i.textoAnterior ? `Antes: ${i.textoAnterior}` : undefined}
                  className="ml-1.5 rounded bg-emerald-400/15 px-1 py-px align-middle text-[9px] font-bold text-emerald-300 uppercase ring-1 ring-emerald-300/30">Actualizada</span>
              )}
            </p>
            {i.sinCambios && <p className="mt-0.5 text-[10.5px] leading-snug text-neutral-300"><span className="font-semibold text-neutral-200">Sin cambios:</span> {i.sinCambios}</p>}
            <p className="mt-0.5 text-[10px] leading-snug text-neutral-400">
              {i.autores.map((a, k) => (
                <span key={a}>{k > 0 && ', '}<span className="font-semibold" style={{ color: colorDe(a) }}>{nombre(a)}</span></span>
              ))}
            </p>
            {i.matices.map((m) => (
              <p key={m.personajeId} className="text-[10px] leading-snug text-neutral-400">
                <span style={{ color: colorDe(m.personajeId) }}>{nombre(m.personajeId)}:</span> {m.matiz}
              </p>
            ))}
            {desenlace ? (
              <p className="mt-1 text-[10px] font-semibold text-neutral-400">
                {desenlace}{i.peticionId ? ` ${i.peticionId}` : ''}{i.motivo ? ` · ${i.motivo}` : ''}
              </p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Button size="sm" disabled={sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined}
                  className={cn('h-6 flex-1 px-2 text-[10.5px] font-semibold', PRINCIPAL)} onClick={() => resolver(`item:${i.id}:aprobar`)}>
                  Aprobar
                </Button>
                <Button size="sm" disabled={sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined}
                  className={cn('h-6 flex-1 px-2 text-[10.5px] font-semibold', SECUNDARIO)} onClick={() => pedirMotivo(`item:${i.id}:rechazar`)}>
                  Rechazar
                </Button>
                <Button size="sm" disabled={sinServidor} title={sinServidor ? SIN_SERVIDOR : 'Abre Pedirle algo con esta propuesta'}
                  className={cn('h-6 w-full px-2 text-[10.5px] font-semibold whitespace-nowrap', SECUNDARIO)} onClick={() => resolver(`item:${i.id}:peticion`)}>
                  Pedir a la oficina
                </Button>
              </div>
            )}
          </div>
        );
      })}
      {(d.preguntas ?? []).length > 0 && (
        <div className="rounded-lg bg-sky-400/8 px-2 py-1.5 ring-1 ring-sky-300/25">
          <p className="text-[9.5px] font-bold tracking-wide text-sky-300 uppercase">Pendiente de tu respuesta</p>
          {d.preguntas!.map((q) => (
            <p key={q.indice} className="mt-0.5 text-[11px] leading-snug text-sky-50">
              {(q.autores ?? [q.autorId]).map((a, k) => (
                <span key={a}>{k > 0 && ', '}<span className="font-semibold" style={{ color: colorDe(a) }}>{nombre(a)}</span></span>
              ))}: {q.texto}
            </p>
          ))}
        </div>
      )}
      {(d.supuestos ?? []).length > 0 && <SupuestosUsados d={d} colorDe={colorDe} nombre={nombre} verPropuesta={verPropuesta} />}
    </div>
  );
}

/**
 * "N supuestos usados", plegado; al desplegarlo, uno por línea. "Corregir" se escribe ahí mismo
 * (sin IA ni otra tarjeta): el supuesto queda tachado con tu valor. "Pedir que revise" hace que
 * quien lo supuso ajuste sus propuestas de esta tarjeta con el dato corregido.
 */
function SupuestosUsados({ d, colorDe, nombre, verPropuesta }: {
  d: Decision; colorDe: (id: string) => string; nombre: (id: string) => string; verPropuesta: (itemId: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [editando, setEditando] = useState<number | null>(null);
  const [valor, setValor] = useState('');
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fallo, setFallo] = useState<number | null>(null);
  const sinServidor = useSinServidor();
  const n = d.supuestos!.length;
  const guardar = async (k: number) => {
    if (!valor.trim()) return;
    setOcupado(k);
    const e = await corregirSupuestoTarjeta(d.id, k, valor);
    setOcupado(null);
    setError(e);
    if (!e) { setEditando(null); setValor(''); }
  };
  const revisar = async (k: number) => {
    setOcupado(k);
    setError(null);
    const e = await revisarSupuestoTarjeta(d.id, k);
    setError(e);
    setFallo(e ? k : null);
    setOcupado(null);
  };
  const tienePropuestas = (autorId: string) => (d.items ?? []).some((i) => i.estado === 'pendiente' && i.autores.includes(autorId));
  return (
    <div className="rounded-lg border border-dashed border-violet-300/40 bg-violet-400/8 px-2 py-1.5">
      <button type="button" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}
        className="flex w-full items-center gap-1 text-left text-[9.5px] font-bold tracking-wide text-violet-300 uppercase">
        <ChevronRight className={cn('size-3 transition-transform', abierto && 'rotate-90')} />
        {n} {n === 1 ? 'supuesto usado' : 'supuestos usados'}
      </button>
      {abierto && d.supuestos!.map((s, k) => (
        <div key={k} className="mt-1 text-[11px] leading-snug text-violet-50">
          <div className="flex items-start gap-1.5">
            <p className="min-w-0 flex-1">
              <span className="font-semibold" style={{ color: colorDe(s.autorId) }}>{nombre(s.autorId)}:</span>{' '}
              {s.correccion ? (
                <>
                  <span className="text-violet-200/60 line-through">{s.texto}</span> <span className="font-semibold text-emerald-200">→ {s.correccion.texto}</span>
                  <span className="ml-1 rounded bg-emerald-400/15 px-1 py-px text-[9px] font-bold text-emerald-300 uppercase ring-1 ring-emerald-300/30">Corregido por Johan</span>
                </>
              ) : s.texto}
              {!s.correccion && temaReservado(s.texto) && <span className="mt-1 block rounded bg-amber-400/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-200 ring-1 ring-amber-300/30">Esto lo decides tú: no debería suponerse</span>}
            </p>
            {editando !== k && (
              <button type="button" title="Escribe aquí tu corrección" onClick={() => { setEditando(k); setValor(s.correccion?.texto ?? ''); setError(null); }}
                className="inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-px text-[10px] font-semibold text-violet-200 ring-1 ring-violet-300/40 hover:bg-violet-300/15">
                <Pencil className="size-3" /> Corregir
              </button>
            )}
          </div>
          {editando === k && (
            <form className="mt-1 flex gap-1" onSubmit={(e) => { e.preventDefault(); void guardar(k); }}>
              <Input autoFocus value={valor} onChange={(e) => setValor(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setEditando(null); }}
                placeholder="Tu valor, por ejemplo: piloto con 5 clientes" className="h-6 border-white/10 bg-white/5 text-[11px] text-neutral-100 placeholder:text-neutral-500" />
              <Button type="submit" size="sm" disabled={!valor.trim() || ocupado === k || sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined} className="h-6 shrink-0 bg-white px-2 text-[10.5px] font-semibold text-neutral-900 hover:bg-white/90">Guardar</Button>
            </form>
          )}
          {/* El resultado de "Pedir que revise" va aquí mismo; el botón no vuelve hasta que corrijas otra vez. */}
          {s.correccion && editando !== k && ocupado !== k && s.revision?.correccionFecha === s.correccion.fecha && s.revision.resultados.length > 0 ? (
            <div className="mt-1 space-y-0.5">
              {s.revision.resultados.map((r) => (
                <p key={r.itemId} className={cn('text-[10.5px] leading-snug', r.cambio ? 'font-semibold text-emerald-200' : 'text-neutral-300')}>
                  {r.cambio ? `✓ Propuesta de ${nombre(s.autorId)} actualizada` : <><span className="font-semibold text-neutral-200">Sin cambios:</span> {r.motivo}</>}
                  {' · '}
                  <button type="button" onClick={() => verPropuesta(r.itemId)} className="font-semibold text-sky-300 underline-offset-2 hover:underline">Ver</button>
                </p>
              ))}
            </div>
          ) : s.correccion && tienePropuestas(s.autorId) && editando !== k && (
            <button type="button" disabled={ocupado === k || sinServidor} onClick={() => void revisar(k)}
              title={sinServidor ? SIN_SERVIDOR : `${nombre(s.autorId)} revisa sus propuestas de esta tarjeta con tu dato (usa la IA)`}
              className="mt-1 inline-flex items-center gap-1 rounded px-1.5 py-px text-[10px] font-semibold text-emerald-200 ring-1 ring-emerald-300/40 hover:bg-emerald-300/15 disabled:opacity-60">
              {ocupado === k ? 'Revisando…' : 'Pedir que revise'}
            </button>
          )}
        </div>
      ))}
      {error && (
        <p className="mt-1 text-[10.5px] leading-snug text-amber-300">
          {error}
          {fallo !== null && (
            <button type="button" disabled={ocupado !== null || sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined} onClick={() => void revisar(fallo)}
              className="ml-1.5 rounded px-1.5 py-px font-semibold text-amber-100 ring-1 ring-amber-300/50 hover:bg-amber-300/15 disabled:opacity-60">
              Reintentar
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/** "Pedir opinión a …" en la tarjeta: la idea es la tarjeta misma; el matiz es opcional. La opinión se ve aquí. */
function OpinionDeTarjeta({ d, coordinadorId, nombre }: { d: Decision; coordinadorId: string; nombre: string }) {
  const opinando = useUi((s) => !!s.escribiendo[coordinadorId]);
  const [abierto, setAbierto] = useState(false);
  const [matiz, setMatiz] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fase = faseDe('opinion');
  const sinServidor = useSinServidor();
  const pedir = async () => {
    setError(null);
    setError(await pedirOpinionTarjeta(coordinadorId, d.id, matiz));
    setAbierto(false);
    setMatiz('');
  };
  return (
    <div className="mt-2 space-y-1.5">
      {d.opinion && (
        <div className={cn('text-neutral-200', d.opinion.anteriorACorreccion && 'opacity-70')}>
          {d.opinion.anteriorACorreccion && (
            <p className="mb-1 inline-block rounded bg-amber-400/15 px-1.5 py-px text-[9.5px] font-bold text-amber-200 uppercase ring-1 ring-amber-300/30">Anterior a la corrección</p>
          )}
          {d.opinion.matiz && <p className="mb-1 text-[10.5px] text-neutral-400">Le preguntaste: «{d.opinion.matiz}»</p>}
          <TarjetaOpinion o={d.opinion.opinion} nombre={nombre} />
        </div>
      )}
      {opinando ? (
        <p className="text-[11px] text-neutral-400 italic">{nombre} está escribiendo su opinión…</p>
      ) : abierto ? (
        <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); void pedir(); }}>
          <Input autoFocus value={matiz} onChange={(e) => setMatiz(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
            placeholder="Matiz opcional: ¿cuál harías primero?" className="h-7 border-white/10 bg-white/5 text-[11.5px] text-neutral-100 placeholder:text-neutral-500" />
          <Button type="submit" size="sm" disabled={sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined}
            className="h-7 shrink-0 bg-white px-2 text-[11px] font-semibold text-neutral-900 hover:bg-white/90">Pedir</Button>
        </form>
      ) : (
        <button type="button" disabled={!!fase || sinServidor}
          title={fase ? `Se conecta en la fase ${fase}` : sinServidor ? SIN_SERVIDOR : 'Evalúa esta tarjeta con su contexto; no hace falta escribir la idea'}
          onClick={() => setAbierto(true)}
          className="inline-flex items-center gap-1 text-[10.5px] text-neutral-400 hover:text-white disabled:opacity-60">
          <MessageCircleQuestion className="size-3.5" /> {d.opinion ? `Pedir otra opinión a ${nombre}` : `Pedir opinión a ${nombre}`}
        </button>
      )}
      {error && <p className="text-[10.5px] text-amber-300">{error}</p>}
    </div>
  );
}

function DetalleReintentos({ corridaId }: { corridaId: string }) {
  const c = useMundo((s) => s.corridas.find((x) => x.id === corridaId));
  const peticiones = useMundo((s) => s.peticiones);
  const personajes = useMundo((s) => s.personajes);
  if (!c) return null;
  const paso = pasoDe(c, peticiones);
  return (
    <div className="mt-1.5 space-y-0.5 rounded-md bg-black/25 p-2 font-mono text-[10.5px] leading-relaxed text-neutral-300">
      <div>repo: {c.repo ?? '—'}</div>
      <div>rama: {c.rama ?? '—'}</div>
      <div>paso: {paso ? `${nombrePaso(paso.id)} (${personajes[paso.agenteId]?.nombre ?? paso.agenteId})` : '—'}</div>
      <div>intentos: {c.intentosPaso} · tokens: {c.tokens.toLocaleString('es-CO')}</div>
    </div>
  );
}

/** Enlace con aspecto de botón (Ver en GitHub). */
const BotonEnlace = ({ url, children, className }: { url: string; children: ReactNode; className?: string }) => (
  <Button size="sm" asChild className={cn('h-8 min-w-0 flex-1 px-2 text-[11.5px] font-semibold', className)}>
    <a href={url} target="_blank" rel="noreferrer"><ExternalLink /> {children}</a>
  </Button>
);

/** Una tarjeta de la bandeja. `grande` (celular): botones de 44 px y letra mayor; sin él, igual que en el PC. */
export function Tarjeta({ d, abierta, alternar, grande }: { d: Decision; abierta: boolean; alternar: () => void; grande?: boolean }) {
  const coordinadorId = useMundo((s) => s.areas.find((a) => a.id === d.areaOrigenId)?.coordinadorId ?? 'juan');
  const coordinador = useMundo((s) => s.personajes[coordinadorId]);
  const critico = useMundo((s) => d.hallazgoId ? s.hallazgos.find((h) => h.id === d.hallazgoId)?.severidad === 'critica' : false);
  const pr = useMundo((s) => (d.prUrl ? s.prs.find((p) => p.url === d.prUrl) : undefined));
  const ciRojo = pr?.estado === 'abierto' && pr.ci === 'rojo';
  const [instruccion, setInstruccion] = useState<string | null>(null);
  // La opción que lleva la instrucción ("Pedir cambios" en la spec, "Dar otra instrucción" en una corrida detenida).
  const [opcionInstruccion, setOpcionInstruccion] = useState('instruccion');
  const [error, setError] = useState<string | null>(null);
  const sinServidor = useSinServidor();
  const resolver = (opcionId: string, texto?: string) => {
    setError(null);
    void resolverDecision(d.id, opcionId, texto).then(setError);
  };
  const Tipo = ICONO_TIPO[d.tipo];
  // Las propuestas guardadas con los botones de antes muestran los de ahora.
  const opciones = opcionesDecision(d);
  /** Rechazar (una propuesta) o Pedir cambios: abre el campo de texto de abajo. */
  const pedirTexto = (opcionId: string) => { setOpcionInstruccion(opcionId); setInstruccion(''); };
  const accionTexto = opciones.find((o) => o.id === opcionInstruccion)?.accion;
  // Rechazar una propuesta o descartar un hallazgo: el motivo es opcional.
  const esRechazo = accionTexto === 'rechazar_propuesta' || accionTexto === 'descartar_hallazgo';
  const esDescarte = accionTexto === 'descartar_hallazgo';

  // Un clic en la tarjeta (fuera de botones, enlaces y campos) despliega o pliega su detalle.
  const alHacerClic = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a, textarea')) return;
    alternar();
  };

  /** En modo real, la fase en que llega una acción todavía no conectada (la misma tabla del servidor). */
  const pendienteDe = (o: Decision['opciones'][number]) => (DEMOSTRACION ? null : accionPendiente(d.tipo, o.accion));
  const opcion = (o: Decision['opciones'][number], clase: string, deshabilitada = false, titulo?: string) => {
    const pendiente = pendienteDe(o);
    return (
      <Button key={o.id} size="sm" disabled={deshabilitada || !!pendiente || sinServidor}
        title={pendiente ? `${pendiente.fase ? `Llega en la fase ${pendiente.fase}. ` : ''}${pendiente.motivo}` : sinServidor ? SIN_SERVIDOR : titulo}
        onClick={() => {
          if (((d.tipo === 'reintentos_agotados' || d.tipo === 'aprobar_spec') && o.accion === 'pedir_cambios') || o.accion === 'rechazar_propuesta' || o.accion === 'descartar_hallazgo') pedirTexto(o.id); else resolver(o.id);
        }}
        className={cn('h-8 min-w-0 flex-1 px-2 text-[11.5px] font-semibold', clase)}>
        <span className="truncate">{o.texto}</span>
        {pendiente && <span className="shrink-0 text-[9.5px] font-normal whitespace-nowrap opacity-80">· {pendiente.fase ? `fase ${pendiente.fase}` : 'en pausa'}</span>}
      </Button>
    );
  };
  const claseDe = (o: Decision['opciones'][number], i: number) =>
    o.accion === 'cancelar_corrida' ? PELIGRO
      : i === 0 && o.accion !== 'descartar_hallazgo' && o.accion !== 'archivar' && d.tipo !== 'alerta' ? PRINCIPAL : SECUNDARIO;

  let botones: ReactNode;
  if (d.tipo === 'revisar_pr' && d.prUrl) {
    // Revisar PR: lo principal es verlo en GitHub; fusionar (con el token de los agentes) solo con
    // el CI en verde.
    const ciVerde = pr?.ci === 'verde';
    const motivo = ciVerde ? undefined : 'El CI no está en verde';
    const fusionar = opciones.filter((o) => o.accion === 'aprobar_paso');
    const resto = opciones.filter((o) => o.accion !== 'aprobar_paso');
    botones = (
      <div className="mt-2.5 space-y-1.5">
        <div className="flex gap-1.5">
          <BotonEnlace url={d.prUrl} className={cn('flex-[1.4]', PRINCIPAL)}>Ver en GitHub</BotonEnlace>
          {fusionar.map((o) => opcion(o, SECUNDARIO, !!motivo, motivo))}
        </div>
        {/* En el celular: ver la app de la corrida antes de fusionar, desde Proyectos. */}
        {grande && (
          <Button size="sm" onClick={() => useMovil.getState().abrir('proyectos')} className={cn('h-8 w-full text-[11.5px] font-semibold', SECUNDARIO)}>
            <MonitorPlay /> Ver app
          </Button>
        )}
        <div className="flex gap-1.5">
          {resto.map((o) => opcion(o, o.accion === 'cancelar_corrida' ? PELIGRO : SECUNDARIO))}
        </div>
      </div>
    );
  } else if (d.tipo === 'aprobar_spec' && d.corridaId) {
    // Aprobar spec: primero se lee la spec y el diseño (con las pantallas de Stitch). En Corrección,
    // el error que documentó Martín (la tarjeta viene de Auditoría).
    const corridaId = d.corridaId;
    const correccion = d.areaOrigenId === 'auditoria';
    botones = (
      <div className="mt-2.5 space-y-1.5">
        <Button size="sm" onClick={() => useUi.getState().abrirDocumento(corridaId)} className={cn('h-8 w-full text-[11.5px] font-semibold', SECUNDARIO)}>
          <FileCheck2 /> {correccion ? 'Ver error documentado' : 'Ver spec y diseño'}
        </Button>
        <div className="flex gap-1.5">{opciones.map((o, i) => opcion(o, claseDe(o, i)))}</div>
      </div>
    );
  } else if (d.tipo === 'propuesta' && !d.items) {
    // La propuesta de un personaje: Aprobar y Rechazar; abajo, a lo ancho, Pedir a la oficina.
    const pedir = opciones.filter((o) => o.accion === 'crear_peticion');
    botones = (
      <div className="mt-2.5 space-y-1.5">
        <div className="flex gap-1.5">{opciones.filter((o) => o.accion !== 'crear_peticion').map((o, i) => opcion(o, claseDe(o, i)))}</div>
        <div className="flex">{pedir.map((o) => opcion(o, SECUNDARIO, false, 'Abre Pedirle algo con el texto de la propuesta'))}</div>
      </div>
    );
  } else if (d.tipo === 'reintentos_agotados' && opciones.some((o) => o.accion === 'autorizar_excepcion')) {
    // Una regla de la fábrica traba la corrida: lo principal es autorizar la excepción; debajo, Reintentar y Cancelar.
    const autorizar = opciones.filter((o) => o.accion === 'autorizar_excepcion');
    botones = (
      <div className="mt-2.5 space-y-1.5">
        <div className="flex">{autorizar.map((o) => opcion(o, PRINCIPAL, false, 'El paso sigue con esa excepción, solo en esta corrida; queda anotada en el PR'))}</div>
        <div className="flex gap-1.5">{opciones.filter((o) => o.accion !== 'autorizar_excepcion').map((o) => opcion(o, o.accion === 'cancelar_corrida' ? PELIGRO : SECUNDARIO))}</div>
      </div>
    );
  } else if (d.tipo === 'reintentos_agotados' && opciones.some((o) => o.accion === 'mandar_a_calidad')) {
    // Corrida detenida: lo principal es que Calidad encuentre dónde está el error; debajo, Reintentar y Cancelar.
    const calidad = opciones.filter((o) => o.accion === 'mandar_a_calidad');
    botones = (
      <div className="mt-2.5 space-y-1.5">
        <div className="flex">{calidad.map((o) => opcion(o, PRINCIPAL, false, 'Brayan revisa dónde está el error y manda la corrida al área responsable'))}</div>
        <div className="flex gap-1.5">{opciones.filter((o) => o.accion !== 'mandar_a_calidad').map((o) => opcion(o, o.accion === 'cancelar_corrida' ? PELIGRO : SECUNDARIO))}</div>
      </div>
    );
  } else if (d.items) {
    // "Propuestas de la junta": los botones de cada propuesta van en el detalle; aquí, "Archivar todas".
    botones = (
      <div className="mt-2.5 flex gap-1.5">
        {opciones.filter((o) => !o.id.startsWith('item:')).map((o) => opcion(o, SECUNDARIO))}
      </div>
    );
  } else {
    botones = (
      <div className="mt-2.5 flex gap-1.5">
        {opciones.map((o, i) => opcion(o, claseDe(o, i)))}
      </div>
    );
  }

  return (
    <article id={`decision-${d.id}`} onClick={alHacerClic} aria-expanded={abierta}
      className={cn(grande && 'tarjeta-grande', 'pointer-events-auto cursor-pointer rounded-xl bg-neutral-900/85 p-3 text-neutral-100 shadow-lg ring-1 backdrop-blur-md transition-colors hover:bg-neutral-900/92',
        critico || d.prioridad === 'urgente' || ciRojo ? 'ring-red-500/70' : abierta ? 'ring-white/25' : 'ring-white/10')}>
      {/* Compacta: área, tipo, título, una línea de contexto y botones. */}
      <div className="flex items-center gap-1.5">
        <EtiquetaArea areaId={d.areaOrigenId} corta />
        <span className="inline-flex min-w-0 items-center gap-1 rounded bg-white/10 px-1.5 py-px text-[9.5px] font-semibold text-neutral-200">
          <Tipo className="size-3 shrink-0" /> <span className="truncate">{TIPO_DECISION[d.tipo]}</span>
        </span>
        {ciRojo && <span className="shrink-0 rounded bg-red-500/85 px-1 py-px text-[9px] font-bold text-white" title="El CI de este PR está en rojo">CI en rojo</span>}
        <span className={cn('ml-auto shrink-0 rounded-full px-1.5 py-px text-[9px] font-semibold capitalize ring-1', PRIORIDAD[d.prioridad])}>{d.prioridad}</span>
        <ChevronDown className={cn('size-3.5 shrink-0 text-neutral-500 transition-transform', abierta && 'rotate-180')} />
      </div>
      <h3 className={cn('mt-1.5 text-[13px] leading-snug font-semibold', !abierta && !grande && 'line-clamp-2', critico && 'text-red-200')}>{d.titulo}</h3>
      <p className={cn('mt-0.5 text-[11.5px] leading-snug text-neutral-400', !abierta && 'truncate')}>{d.contexto}</p>

      {/* Desplegada: el detalle de la decisión. */}
      {abierta && (
        <div className="mt-1.5 border-t border-white/8 pt-1.5">
          <div className="text-[9.5px] font-bold tracking-wide text-red-400 uppercase">Espera a Johan · {haceCuanto(d.creada)}</div>
          {d.hallazgoId && <DelHallazgo hallazgoId={d.hallazgoId} />}
          {d.prUrl && <DelPr url={d.prUrl} />}
          {d.enlaces && d.enlaces.length > 0 && <Enlaces enlaces={d.enlaces} />}
          {d.corridaId && <DeLaCorrida corridaId={d.corridaId} />}
          {d.items && <PropuestasDeJunta d={d} resolver={resolver} pedirMotivo={pedirTexto} />}
          {d.propuesta && <p className="mt-1 rounded-md bg-amber-400/10 px-2 py-1 text-[11.5px] leading-snug text-amber-50 ring-1 ring-amber-300/30">{d.propuesta.texto}</p>}
          {d.tipo === 'reintentos_agotados' && d.corridaId && <DetalleReintentos corridaId={d.corridaId} />}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {d.origen && (
              <button className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-300 hover:text-sky-200"
                onClick={() => (d.origen!.tipo === 'junta' ? useUi.getState().abrirJunta(d.origen!.id) : useUi.getState().abrirConversacion(d.origen!.id))}>
                <MessagesSquare className="size-3.5" /> {d.origen.tipo === 'junta' ? 'Ver la junta' : 'Ver la conversación'}
              </button>
            )}
            {d.prUrl && d.tipo !== 'revisar_pr' && (
              <a href={d.prUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-sky-300 hover:text-sky-200">
                <ExternalLink className="size-3.5" /> Abrir en GitHub
              </a>
            )}
          </div>
          {coordinador && <OpinionDeTarjeta d={d} coordinadorId={coordinadorId} nombre={coordinador.nombre} />}
        </div>
      )}

      {instruccion !== null ? (
        <div className="mt-2.5 space-y-1.5">
          <Textarea autoFocus value={instruccion} onChange={(e) => setInstruccion(e.target.value)} rows={2}
            placeholder={esDescarte ? '¿Por qué? (opcional) Ej.: es intencional, no es un error.' : esRechazo ? '¿Por qué? (opcional) Ej.: no es prioridad este mes.' : d.tipo === 'aprobar_spec' ? 'Ej.: agrega la talla del producto y quita el carrusel de fotos.' : 'Ej.: guarda el historial en una tabla aparte y no toques la existente.'}
            className="min-h-0 resize-none border-white/10 bg-white/5 text-[12px] text-neutral-100 placeholder:text-neutral-500" />
          <div className="flex gap-1.5">
            <Button size="sm" disabled={(!esRechazo && !instruccion.trim()) || sinServidor} title={sinServidor ? SIN_SERVIDOR : undefined}
              onClick={() => { resolver(opcionInstruccion, instruccion.trim() || undefined); if (esRechazo) setInstruccion(null); }}
              className={cn('h-8 flex-1 text-[11.5px] font-semibold', esRechazo ? PELIGRO : PRINCIPAL)}>{esRechazo ? <X /> : <Send />} {esDescarte ? 'Descartar' : esRechazo ? 'Rechazar' : 'Enviar instrucción'}</Button>
            <Button size="sm" onClick={() => setInstruccion(null)} className={cn('h-8 text-[11.5px]', SECUNDARIO)}>Volver</Button>
          </div>
        </div>
      ) : botones}
      {error && <p className="mt-1.5 text-[10.5px] leading-snug text-amber-300">{error}</p>}
    </article>
  );
}

/** Una decisión que salió de la bandeja: cómo salió, con qué acción, cuándo y qué pasó. */
export function EntradaHistorial({ d, grande }: { d: Decision; grande?: boolean }) {
  const estado = d.estado === 'pendiente' ? null : ESTADO_DECISION[d.estado];
  const opcion = opcionesDecision(d).find((o) => o.id === d.eleccion);
  return (
    <article className={cn(grande && 'tarjeta-grande', 'pointer-events-auto rounded-xl bg-neutral-900/80 p-2.5 text-neutral-100 ring-1 ring-white/10 backdrop-blur-md')}>
      <div className="flex items-center gap-1.5">
        <EtiquetaArea areaId={d.areaOrigenId} corta />
        <span className="truncate rounded bg-white/10 px-1.5 py-px text-[9.5px] font-semibold text-neutral-200">{TIPO_DECISION[d.tipo]}</span>
        {estado && <span className={cn('ml-auto shrink-0 rounded px-1.5 py-px text-[9px] font-bold', estado.clase)}>{estado.texto}</span>}
      </div>
      <h3 className="mt-1 line-clamp-2 text-[12px] leading-snug font-semibold">{d.titulo}</h3>
      <div className="mt-1 text-[10.5px] leading-snug text-neutral-400">
        {opcion ? <>Acción: <span className="text-neutral-200">{opcion.texto}</span> · </> : null}
        {d.resueltaEn ? hora(d.resueltaEn) : ''}
      </div>
      {d.resultado && <p className="mt-0.5 text-[10.5px] leading-snug text-neutral-300">{d.resultado}</p>}
    </article>
  );
}

const Vacio = ({ children }: { children: ReactNode }) => (
  <div className="pointer-events-auto rounded-xl bg-neutral-900/70 p-4 text-center text-[12px] text-neutral-400 ring-1 ring-white/10 backdrop-blur-md">{children}</div>
);

export function DecisionCards() {
  const decisiones = useMundo((s) => s.decisiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const pendientes = ordenarDecisiones(decisiones, hallazgos);
  const historial = historialDecisiones(decisiones);
  const [vista, setVista] = useState<'bandeja' | 'historial'>('bandeja');
  // Solo una tarjeta desplegada a la vez.
  const [abierta, setAbierta] = useState<string | null>(null);

  const pestana = (id: typeof vista, texto: ReactNode) => (
    <button onClick={() => setVista(id)} aria-pressed={vista === id}
      className={cn('rounded-md px-2 py-0.5 font-semibold transition-colors', vista === id ? 'bg-white/15 text-white' : 'text-neutral-400 hover:text-neutral-200')}>
      {texto}
    </button>
  );

  return (
    <div className="pointer-events-none absolute top-[88px] bottom-12 left-3 z-10 flex w-[300px] flex-col">
      <div className="pointer-events-auto mb-1.5 flex items-center gap-1 rounded-lg bg-neutral-900/70 px-1.5 py-1 text-[11px] text-neutral-300 ring-1 ring-white/10 backdrop-blur-md">
        {pestana('bandeja', <>Bandeja{pendientes.length ? <span className="ml-1 text-red-300">{pendientes.length}</span> : null}</>)}
        {pestana('historial', 'Historial')}
        <span className="ml-auto pr-1.5 text-[10.5px] text-neutral-500">{vista === 'bandeja' ? 'ordenada por Juan' : 'lo más reciente arriba'}</span>
      </div>
      {/* Radix envuelve el contenido en un div con display: table, que crece con el texto más largo;
          como bloque normal respeta el ancho de la columna y los textos se recortan con "…". */}
      <ScrollArea className="pointer-events-auto min-h-0 flex-1 pr-1 [&_[data-slot=scroll-area-viewport]>div]:block!">
        <div className="flex flex-col gap-2 pb-1">
          {vista === 'bandeja' ? (
            <>
              {pendientes.map((d) => (
                <Tarjeta key={d.id} d={d} abierta={abierta === d.id} alternar={() => setAbierta(abierta === d.id ? null : d.id)} />
              ))}
              {!pendientes.length && <Vacio>No hay nada pendiente. Juan te avisará cuando llegue algo.</Vacio>}
            </>
          ) : (
            <>
              {agruparPorDia(historial, (d) => d.resueltaEn).map((g) => (
                <div key={g.dia} className="flex flex-col gap-2">
                  <SeparadorDia fecha={g.dia} fondo />
                  {g.items.map((d) => <EntradaHistorial key={d.id} d={d} />)}
                </div>
              ))}
              {!historial.length && <Vacio>Todavía no hay decisiones resueltas, archivadas ni cerradas.</Vacio>}
            </>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
