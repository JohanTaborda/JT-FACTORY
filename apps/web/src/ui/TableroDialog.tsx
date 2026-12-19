// Vista ampliada de una pizarra o pantalla de área: lo mismo que se ve en el tablero 3D, pero
// completo y legible. Cada tablero muestra su trabajo real (corridas, PRs, hallazgos, ritmo de
// entregas o costos) y debajo el registro de actividad del área.
import { useState, type ReactNode } from 'react';
import type { Hallazgo } from '@jt/shared';
import { ExternalLink, MonitorSmartphone, ScanSearch, StickyNote } from 'lucide-react';
import { haceCuanto, hora, type EtiquetaActividad } from '@jt/shared';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { areaDe, muebles } from '@/plano';
import { carrilPorId, corridaAbierta, nombrePaso, pasoDe, rutaDe } from '@/carriles';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { columnasCalidad, columnasProducto, columnasRevops, semanasRitmo, tituloCorrida, type Columna } from '@/scene/dibujosTablero';
import { EtiquetaArea } from './DecisionCards';
import { CI, ESTADO_CORRIDA } from './formato';
import { DEMOSTRACION } from '@/net/modo';
import { decidirHallazgo, revisarAuditoria } from '@/net/api';
import { Button } from '@/components/ui/button';
import { ProyectosDialog } from './ProyectosDialog';

const NOTAS: Record<string, string> = {
  '#fde68a': 'bg-amber-200', '#bfdbfe': 'bg-sky-200', '#bbf7d0': 'bg-emerald-200', '#fecaca': 'bg-red-200', '#fbcfe8': 'bg-pink-200',
};
const ETIQUETA: Record<EtiquetaActividad, string> = {
  IMPORTANTE: 'bg-amber-400 text-neutral-900', 'CRÍTICO': 'bg-red-500 text-white',
  MENOR: 'bg-yellow-200 text-neutral-900', 'DECISIÓN': 'bg-sky-500 text-white',
};

const Seccion = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section>
    <h3 className="mb-1.5 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">{titulo}</h3>
    {children}
  </section>
);
const Vacio = ({ texto }: { texto: string }) => <p className="text-[12.5px] text-neutral-500">{texto}</p>;

/** Columnas de notas adhesivas: cada nota es una corrida. */
function Kanban({ columnas }: { columnas: Columna[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {columnas.map((col) => (
        <div key={col.nombre} className="min-w-0">
          <div className="mb-1 border-b border-white/15 pb-0.5 text-[10.5px] font-bold tracking-wide text-neutral-400 uppercase">{col.nombre}</div>
          <div className="space-y-1.5">
            {col.notas.map((n, i) => (
              <div key={i} className={cn('rotate-[-0.6deg] rounded-sm p-2 text-neutral-800 shadow-md', NOTAS[col.color] ?? 'bg-amber-200')}>
                <div className="text-[12px] leading-snug font-bold">{n.texto}</div>
                {n.detalle && <div className="mt-0.5 text-[10.5px] font-semibold text-neutral-600">{n.detalle}</div>}
              </div>
            ))}
            {!col.notas.length && <div className="text-[11px] text-neutral-600">—</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

function ListaCorridas({ areaId, color }: { areaId: string; color: string }) {
  const corridas = useMundo((s) => s.corridas);
  const peticiones = useMundo((s) => s.peticiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const personajes = useMundo((s) => s.personajes);
  const lista = corridas.filter((c) => corridaAbierta(c) && pasoDe(c, peticiones)?.areaId === areaId);
  if (!lista.length) return <Vacio texto="Ninguna corrida tiene un paso en esta área ahora." />;
  return (
    <div className="space-y-1.5">
      {lista.map((c) => {
        const ruta = rutaDe(c, peticiones);
        const paso = ruta[c.pasoActual];
        return (
          <div key={c.id} className="rounded-lg bg-white/5 p-2.5 ring-1 ring-white/8">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">{tituloCorrida(c, { corridas, peticiones, hallazgos })}</span>
              <span className={cn('shrink-0 rounded px-1.5 py-px text-[10px] font-bold', ESTADO_CORRIDA[c.estado].clase)}>{ESTADO_CORRIDA[c.estado].texto}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full" style={{ width: `${((c.pasoActual + 1) / ruta.length) * 100}%`, background: color }} />
            </div>
            <div className="mt-1 flex justify-between text-[10.5px] text-neutral-400">
              <span>{carrilPorId[c.carrilId].nombre} · {paso ? `${nombrePaso(paso.id)} (${personajes[paso.agenteId]?.nombre ?? paso.agenteId})` : ''}</span>
              <span>paso {c.pasoActual + 1} de {ruta.length}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ListaPrs() {
  const prs = useMundo((s) => s.prs);
  const lista = [...prs].sort((a, b) => (b.fusionado ?? b.abierto).localeCompare(a.fusionado ?? a.abierto)).slice(0, 8);
  return (
    <div className="space-y-1.5">
      {lista.map((p) => (
        <div key={p.repo + p.numero} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 p-2.5 ring-1 ring-white/8">
          <div className="min-w-0">
            <div className="truncate text-[12.5px] font-semibold">#{p.numero} · {p.titulo}</div>
            <div className="text-[10.5px] text-neutral-400">
              <span className="font-mono">{p.repo}</span> · {p.estado === 'fusionado' ? `fusionado ${haceCuanto(p.fusionado!)}` : p.estado === 'cerrado' ? 'cerrado' : `abierto ${haceCuanto(p.abierto)}`}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className={cn('rounded px-1.5 py-px text-[10px] font-bold', p.estado === 'fusionado' ? 'bg-violet-500/80 text-white' : CI[p.ci].clase)}>
              {p.estado === 'fusionado' ? 'Fusionado' : CI[p.ci].texto}
            </span>
            <a href={p.url} target="_blank" rel="noreferrer" className="text-sky-300 hover:text-sky-200" title="Abrir en GitHub"><ExternalLink className="size-3.5" /></a>
          </div>
        </div>
      ))}
    </div>
  );
}

function Ritmo() {
  const ritmo = useMundo((s) => s.ritmo);
  const prs = useMundo((s) => s.prs);
  const ciclo = useMundo((s) => s.metricas.tiempoCicloHoras);
  const semanas = semanasRitmo(ritmo, prs, ciclo);
  const max = Math.max(1, ...semanas.map((x) => x.fusionados));
  return (
    <div className="space-y-1">
      {semanas.map((x) => (
        <div key={x.etiqueta} className="flex items-center gap-2 text-[12px]">
          <span className="w-[66px] shrink-0 whitespace-nowrap text-neutral-400">{x.etiqueta === 'Esta' ? 'Esta sem.' : x.etiqueta}</span>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/8">
            <div className="h-full rounded-full bg-[#D85A9C]" style={{ width: `${(x.fusionados / max) * 100}%` }} />
          </div>
          <span className="w-[52px] shrink-0 text-right font-semibold tabular-nums">{x.fusionados} PRs</span>
          <span className="w-[56px] shrink-0 text-right text-neutral-400 tabular-nums">{x.ciclo === undefined ? '—' : `${x.ciclo} h`}</span>
        </div>
      ))}
      <p className="pt-1 text-[11px] text-neutral-500">
        PRs fusionados por semana y tiempo de ciclo (de la petición al PR listo).
        {DEMOSTRACION ? ' Datos de ejemplo que imitan los de GitHub.' : ' Los PRs salen de GitHub; el tiempo de ciclo, de las corridas de los carriles con su PR listo.'}
      </p>
    </div>
  );
}

function Costos() {
  const costos = useMundo((s) => s.costos);
  const uso = useMundo((s) => s.metricas.usoPlanSemana);
  const faseUso = useMundo((s) => s.pendientes.uso);
  const aviso = useMundo((s) => s.alertas.usoPlanAviso);
  const total = costos.costos.reduce((t, c) => t + c.mensual, 0);
  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg ring-1 ring-white/8">
        {costos.costos.map((c) => (
          <div key={c.concepto} className="flex items-center justify-between gap-2 border-b border-white/6 bg-white/5 px-2.5 py-1.5 text-[12.5px]">
            <span>{c.concepto}{c.nota && <span className="text-neutral-500"> · {c.nota}</span>}</span>
            <span className="font-semibold tabular-nums">{c.mensual.toLocaleString('es-CO')} {costos.moneda}</span>
          </div>
        ))}
        <div className="flex items-center justify-between bg-white/10 px-2.5 py-1.5 text-[13px] font-bold">
          <span>Total al mes</span>
          <span className="tabular-nums">{total.toLocaleString('es-CO')} {costos.moneda}</span>
        </div>
      </div>
      <div>
        <div className="flex justify-between text-[12px]"><span className="text-neutral-400">Uso del plan esta semana</span><span className="font-semibold">{faseUso ? `— (fase ${faseUso})` : `${uso} %`}</span></div>
        {!faseUso && <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-white/10">
          <div className={cn('h-full rounded-full', uso > aviso ? 'bg-red-400' : 'bg-emerald-400')} style={{ width: `${uso}%` }} />
          <div className="absolute inset-y-0 w-0.5 bg-amber-300" style={{ left: `${aviso}%` }} />
        </div>}
        <p className="mt-1 text-[11px] text-neutral-500">Costos fijos de data/costos.json{DEMOSTRACION ? ' (de ejemplo)' : ''}. No es un presupuesto que baja: el plan tiene un tope semanal.</p>
      </div>
    </div>
  );
}

const SEVERIDAD: Record<Hallazgo['severidad'], string> = { baja: 'baja', media: 'media', alta: 'alta', critica: 'crítica' };
const ESTADO_HALLAZGO: Record<Hallazgo['estado'], string> = { nuevo: 'nuevo', por_confirmar: 'por confirmar', aprobado: 'en corrección', descartado: 'descartado', corregido: 'corregido' };

/** Revisar ahora: Martín revisa lo que cambió desde la última revisión, sin esperar la semana. */
function RevisarAhora() {
  const conectado = useMundo((s) => s.conexion === 'en_linea');
  // Martín también trabaja en las corridas (documenta errores): solo cuenta la revisión.
  const revisando = useMundo((s) => !!s.ahora?.martin?.startsWith('Revisa los cambios'));
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const motivo = DEMOSTRACION ? 'En la Demostración no se revisa nada.' : !conectado ? 'Sin conexión con el servidor.' : revisando ? 'Martín ya está revisando.' : null;
  return (
    <div className="mb-2.5 rounded-lg bg-white/5 p-2.5 ring-1 ring-white/8">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11.5px] text-neutral-400">Martín revisa cada semana lo que cambió en develop. También puedes pedirla ahora.</span>
        <Button size="sm" disabled={!!motivo || enviando} title={motivo ?? undefined}
          onClick={async () => { setEnviando(true); const r = await revisarAuditoria(); setMensaje({ ok: r.ok, texto: r.mensaje }); setEnviando(false); }}>
          <ScanSearch className="size-3.5" />{revisando ? 'Revisando…' : 'Revisar ahora'}
        </Button>
      </div>
      {mensaje && <div className={cn('mt-1.5 text-[11.5px]', mensaje.ok ? 'text-emerald-300' : 'text-amber-300')}>{mensaje.texto}</div>}
    </div>
  );
}

/** Los botones de un hallazgo de severidad baja (los demás se deciden en su tarjeta de la bandeja). */
function AccionesHallazgo({ id }: { id: string }) {
  const [descartando, setDescartando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const hacer = async (accion: 'corregir' | 'descartar') => {
    setEnviando(true);
    setError(await decidirHallazgo(id, accion, accion === 'descartar' ? motivo.trim() || undefined : undefined));
    setEnviando(false);
  };
  return (
    <div className="mt-2 space-y-1.5">
      {descartando ? (
        <div className="flex gap-1.5">
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} placeholder="¿Por qué? (opcional)"
            className="min-w-0 flex-1 rounded-md bg-black/30 px-2 py-1 text-[12px] ring-1 ring-white/10 outline-none focus:ring-white/30" />
          <Button size="sm" variant="secondary" disabled={enviando} onClick={() => hacer('descartar')}>Descartar</Button>
          <Button size="sm" variant="ghost" onClick={() => setDescartando(false)}>Cancelar</Button>
        </div>
      ) : (
        <div className="flex gap-1.5">
          <Button size="sm" disabled={enviando} onClick={() => hacer('corregir')}>Aprobar corrección</Button>
          <Button size="sm" variant="secondary" disabled={enviando} onClick={() => setDescartando(true)}>Descartar</Button>
        </div>
      )}
      {error && <div className="text-[11.5px] text-red-300">{error}</div>}
    </div>
  );
}

const ORDEN_SEVERIDAD: Record<Hallazgo['severidad'], number> = { critica: 0, alta: 1, media: 2, baja: 3 };
const abierto = (h: Hallazgo) => h.estado === 'nuevo' || h.estado === 'por_confirmar' || h.estado === 'aprobado';
/** Primero los abiertos, de más a menos grave; después los cerrados, el más reciente primero. */
const ordenar = (hs: Hallazgo[]) => [...hs].sort((a, b) => Number(abierto(b)) - Number(abierto(a))
  || (abierto(a) ? ORDEN_SEVERIDAD[a.severidad] - ORDEN_SEVERIDAD[b.severidad] : 0) || b.fecha.localeCompare(a.fecha));
/** El detalle en texto plano (Martín lo escribe en Markdown). */
const sinMarcas = (t: string) => t.replace(/\*\*|__|^#+\s*/gm, '');

function Hallazgos() {
  const hallazgos = ordenar(useMundo((s) => s.hallazgos));
  return (
    <div>
      <RevisarAhora />
      {!hallazgos.length && <div className="text-[12px] text-neutral-500">Todavía no hay hallazgos.</div>}
      <div className="space-y-1.5">
        {hallazgos.map((x) => (
          <div key={x.id} className={cn('rounded-lg bg-white/5 p-2.5 ring-1', x.severidad === 'critica' && x.estado === 'nuevo' ? 'ring-red-500/60' : 'ring-white/8')}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-semibold">{x.titulo}</span>
              <span className="shrink-0 rounded bg-white/10 px-1.5 py-px text-[10px] font-bold">{x.origen === 'sentry' ? 'Sentry' : 'Revisión'} · {SEVERIDAD[x.severidad]} · {ESTADO_HALLAZGO[x.estado]}</span>
            </div>
            <div className="mt-0.5 line-clamp-4 whitespace-pre-wrap text-[11.5px] text-neutral-400">{sinMarcas(x.detalle)}</div>
            <div className="mt-0.5 font-mono text-[10.5px] text-neutral-500">{x.repo}{x.archivo ? ' · ' + x.archivo + (x.linea ? ':' + x.linea : '') : ''}{x.usuariosAfectados !== undefined ? ' · ' + x.usuariosAfectados + ' usuarios afectados' : ''}</div>
            {x.motivoCierre && <div className="mt-0.5 text-[11px] text-neutral-500">{x.motivoCierre}</div>}
            {x.severidad === 'baja' && x.estado === 'nuevo' && <AccionesHallazgo id={x.id} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TableroDialog() {
  const indice = useUi((s) => s.tablero);
  const actividad = useMundo((s) => s.actividad);
  const corridas = useMundo((s) => s.corridas);
  const peticiones = useMundo((s) => s.peticiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const t = indice === null ? null : muebles.tableros[indice];
  const areaId = t ? areaDe(t.pos) : null;
  const color = useMundo((s) => s.areas.find((a) => a.id === areaId)?.color ?? '#999');
  const lineas = actividad.filter((a) => a.areaId === areaId);
  const datos = { corridas, peticiones, hallazgos };

  const contenido = (): { titulo: string; cuerpo: ReactNode; esLista?: boolean } => {
    if (!t || !areaId) return { titulo: '', cuerpo: null };
    const pizarra = t.tipo === 'pizarra';
    if (areaId === 'producto' && pizarra) return { titulo: 'Corridas por columna', cuerpo: <Kanban columnas={columnasProducto(datos)} /> };
    if (areaId === 'qa' && pizarra) return { titulo: 'Corridas por columna', cuerpo: <Kanban columnas={columnasCalidad(datos)} /> };
    if (areaId === 'revops' && pizarra) return { titulo: 'Investigar y Campaña', cuerpo: <Kanban columnas={columnasRevops(datos)} /> };
    if (areaId === 'revops') return { titulo: 'Por semana', cuerpo: <Ritmo /> };
    if (areaId === 'administracion' && pizarra) return { titulo: 'Costos fijos del mes', cuerpo: <Costos /> };
    if (areaId === 'auditoria') return { titulo: 'Hallazgos', cuerpo: <Hallazgos /> };
    if ((areaId === 'desarrollo' && !pizarra) || areaId === 'devsecops') return { titulo: 'Pull requests', cuerpo: <ListaPrs /> };
    return { titulo: 'Corridas en el área', cuerpo: <ListaCorridas areaId={areaId} color={color} />, esLista: true };
  };
  const { titulo, cuerpo, esLista } = contenido();

  // La pantalla de Gerencia es la de Proyectos: se agranda con la lista y la vista previa.
  if (areaId === 'gerencia') return <ProyectosDialog abierto alCerrar={() => useUi.getState().abrirTablero(null)} />;

  return (
    <Dialog open={!!t} onOpenChange={(v) => !v && useUi.getState().abrirTablero(null)}>
      <DialogContent
        className="dark max-w-[640px] border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[640px]"
        onEscapeKeyDown={(e) => e.stopPropagation()}
      >
        {t && areaId && (
          <>
            <DialogHeader>
              <div className="flex items-center gap-2"><EtiquetaArea areaId={areaId} /></div>
              <DialogTitle className="flex items-center gap-2 text-[17px]">
                {t.tipo === 'pizarra' ? <StickyNote className="size-4" /> : <MonitorSmartphone className="size-4" />}
                {t.titulo}
              </DialogTitle>
              <DialogDescription className="text-neutral-400">
                {t.tipo === 'pizarra' ? 'Pizarra del área' : 'Pantalla del área'}: el trabajo real del área (en la Etapa A, con datos de ejemplo).
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
              <Seccion titulo={titulo}>{cuerpo}</Seccion>
              {/* Los kanban ya muestran las corridas; el resto suma las del área. */}
              {!esLista && areaId !== 'producto' && areaId !== 'qa' && (
                <Seccion titulo="Corridas en el área"><ListaCorridas areaId={areaId} color={color} /></Seccion>
              )}
              <Seccion titulo="Registro del área">
                {!lineas.length && <Vacio texto="Todavía no hay registros." />}
                <div className="space-y-1">
                  {lineas.map((l) => (
                    <div key={l.id} className="flex gap-2 text-[12px]">
                      <span className="shrink-0 font-mono text-[10.5px] text-neutral-500">{hora(l.fecha)}</span>
                      <span className="text-neutral-200">
                        {l.texto}
                        {l.etiqueta && <span className={cn('ml-1 rounded px-1 py-px text-[9px] font-bold', ETIQUETA[l.etiqueta])}>{l.etiqueta}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </Seccion>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
