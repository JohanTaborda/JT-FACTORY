// Personaje seleccionado: figura, nombre, cargo, chip de IA, estado, qué hace ahora y su
// registro. Con un coordinador aparecen Chatear y Pedir opinión formal. Si se eligió un
// área, el panel suma las pestañas Equipo, Corridas, Historial y En vivo (el registro de toda el área).
// El panel de Johan muestra su historial de juntas.
import { useMemo } from 'react';
import { MessageSquare, MonitorSmartphone, Sparkles, StickyNote, X } from 'lucide-react';
import type { AreaId } from '@jt/shared';
import { hora } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { areaDe, muebles } from '@/plano';
import { carrilPorId, corridaAbierta, nombrePaso, numeroCorrida, pasoDe, rutaDe } from '@/carriles';
import { esCoordinador, useMundo, type PersonajeMundo } from '@/store/mundo';
import { useUi, type Pestana } from '@/store/ui';
import { useVisual } from '@/store/visual';
import { pedirOpinion } from '@/net/api';
import { faseDe } from '@/net/modo';
import { Avatar } from './Avatar';
import { ChipModelo } from './ChipModelo';
import { SIN_SERVIDOR, useSinServidor } from './conexion';
import { Chat } from './Chat';
import { HistorialJuntas } from './HistorialJuntas';
import { SeparadorDia } from './SeparadorDia';
import { EtiquetaArea } from './DecisionCards';
import { Panel } from './Panel';
import { agruparPorDia, ESTADO_CORRIDA, ESTADO_PERSONAJE } from './formato';

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Qué hace la persona ahora: lo que hace en su corrida, su entrega o, si está libre, su descanso. */
function useQueHace(p: PersonajeMundo | undefined) {
  const haciendo = useMundo((s) => (p ? s.ahora[p.id] : undefined));
  const areas = useMundo((s) => s.areas);
  const pendientes = useMundo((s) => s.metricas.esperanAJohan);
  const excursion = useVisual((s) => (p ? s.excursiones[p.id] : undefined));
  if (!p) return '';
  const corrida = p.corridaId ? ` ${numeroCorrida(p.corridaId)}` : '';
  const area = (id?: string) => areas.find((a) => a.id === id)?.nombre ?? 'otra área';
  switch (p.estado) {
    case 'en_transito':
      return p.destinoAreaId === p.areaId ? 'Vuelve a su puesto' : `Lleva la corrida${corrida} a ${area(p.destinoAreaId)}`;
    case 'entregando': return `Deja la corrida${corrida} en la bandeja de ${area(p.destinoAreaId)}`;
    case 'en_junta': return 'En junta, en la sala de juntas';
    case 'inactivo':
      if (p.tipo === 'gerente') return `Revisa la bandeja: ${pendientes} ${pendientes === 1 ? 'decisión espera' : 'decisiones esperan'}`;
      return excursion?.tipo === 'cafe' ? 'Libre: toma un café mientras llega trabajo a su área'
        : excursion ? 'Libre: conversa con un compañero' : 'Libre: no tiene un paso de corrida ahora';
    default:
      if (p.tipo === 'gerente') return `Revisa la bandeja: ${pendientes} ${pendientes === 1 ? 'decisión espera' : 'decisiones esperan'}`;
      return haciendo ? mayuscula(haciendo) : 'Sin corrida asignada';
  }
}

/** Con un área elegida, el registro se ve en la pestaña En vivo y aquí solo queda "Ahora". */
function Perfil({ p, conRegistro = true }: { p: PersonajeMundo; conRegistro?: boolean }) {
  const ahora = useQueHace(p);
  const registro = useMundo((s) => s.registro[p.id]);
  const escribiendo = useUi((s) => !!s.escribiendo[p.id]);
  const faseChat = faseDe('chat');
  const sinServidor = useSinServidor();
  const enFase = faseChat ? `Se conecta en la fase ${faseChat}` : sinServidor ? SIN_SERVIDOR : undefined;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3">
      {esCoordinador(p) && (
        <div className="mb-2 flex shrink-0 gap-1.5">
          <Button size="sm" className="h-7 flex-1 bg-white text-[11.5px] font-semibold text-neutral-900 hover:bg-white/90" disabled={!!faseChat || sinServidor} title={enFase}
            onClick={() => useUi.getState().setChat(true)}>
            <MessageSquare /> Chatear
          </Button>
          <Button size="sm" variant="ghost" disabled={escribiendo || !!faseChat || sinServidor} title={enFase}
            className="h-7 flex-1 text-[11.5px] text-neutral-200 ring-1 ring-white/15 hover:bg-white/10 hover:text-white"
            onClick={() => { useUi.getState().setChat(true); void pedirOpinion(p.id); }}>
            <Sparkles /> Pedir opinión formal
          </Button>
        </div>
      )}
      {esCoordinador(p) && faseChat && (
        <p className="-mt-1 mb-2 shrink-0 text-[10px] text-neutral-500">El chat y la opinión formal con IA se conectan en la fase {faseChat}.</p>
      )}
      <div className="shrink-0 rounded-lg bg-white/5 px-2.5 py-1.5 ring-1 ring-white/8">
        <div className="text-[10px] text-neutral-500">Ahora</div>
        <div className="text-[12.5px] font-medium text-neutral-100">{ahora}</div>
      </div>
      {p.tipo === 'gerente' ? <HistorialJuntas /> : conRegistro && (
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg bg-black/25 p-2 font-mono text-[10.5px] leading-relaxed text-neutral-300">
          {(registro ?? []).map((r, i) => (
            <div key={i}><span className="text-neutral-500">[{hora(r.fecha)}]</span> {r.texto}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Lo que pasa en el área en este momento: el registro de toda su gente, lo más reciente arriba. */
function EnVivo({ areaId }: { areaId: AreaId }) {
  const personajes = useMundo((s) => s.personajes);
  const registro = useMundo((s) => s.registro);
  const lineas = useMemo(() => Object.values(personajes)
    .filter((p) => p.areaId === areaId)
    .flatMap((p) => (registro[p.id] ?? []).map((r) => ({ ...r, nombre: p.nombre })))
    .sort((a, b) => b.orden - a.orden), [personajes, registro, areaId]);
  return (
    <div className="mx-3 mb-3 min-h-0 flex-1 overflow-y-auto rounded-lg bg-black/25 p-2 font-mono text-[10.5px] leading-relaxed text-neutral-300">
      {agruparPorDia(lineas, (r) => r.fecha).map((g) => (
        <div key={g.dia}>
          <SeparadorDia fecha={g.dia} />
          {g.items.map((r, i) => (
            <div key={i}><span className="text-neutral-500">[{hora(r.fecha)}]</span> <span className="text-neutral-100">{r.nombre}:</span> {r.texto}</div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Equipo({ areaId }: { areaId: AreaId }) {
  const personajes = useMundo((s) => s.personajes);
  const miembros = useMemo(() => Object.values(personajes).filter((p) => p.areaId === areaId), [personajes, areaId]);
  return (
    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-3">
      {miembros.map((m) => (
        <button key={m.id} onClick={() => useUi.getState().seleccionarPersonaje(m.id)}
          className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/8">
          <Avatar a={m.apariencia} tam={28} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[12px] font-semibold">{m.nombre} <ChipModelo personaje={m} /></div>
            <div className="truncate text-[10.5px] text-neutral-400">{m.rol}</div>
          </div>
          <span className="flex items-center gap-1 text-[10px] text-neutral-400">
            <span className={cn('size-1.5 rounded-full', ESTADO_PERSONAJE[m.estado].color)} />
            {ESTADO_PERSONAJE[m.estado].texto}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Corridas abiertas cuyo paso actual es de esta área: número, carril, paso, quién y avance en la ruta. */
function Corridas({ areaId, color }: { areaId: AreaId; color: string }) {
  const corridas = useMundo((s) => s.corridas);
  const peticiones = useMundo((s) => s.peticiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const personajes = useMundo((s) => s.personajes);
  const lista = useMemo(() => corridas.filter((c) => corridaAbierta(c) && pasoDe(c, peticiones)?.areaId === areaId)
    .sort((a, b) => a.id.localeCompare(b.id, 'es', { numeric: true })), [corridas, peticiones, areaId]);
  return (
    <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
      {lista.map((c) => {
        const ruta = rutaDe(c, peticiones);
        const paso = ruta[c.pasoActual];
        const titulo = peticiones.find((p) => p.id === c.peticionId)?.texto ?? hallazgos.find((h) => h.id === c.hallazgoId)?.titulo ?? '';
        return (
          <div key={c.id} className="rounded-lg bg-white/5 p-2 ring-1 ring-white/8">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[12px] font-semibold">{numeroCorrida(c.id)} · {titulo}</span>
              <span className={cn('shrink-0 rounded px-1.5 py-px text-[9.5px] font-bold', ESTADO_CORRIDA[c.estado].clase)}>{ESTADO_CORRIDA[c.estado].texto}</span>
            </div>
            <div className="mt-0.5 truncate text-[10.5px] text-neutral-400">
              {carrilPorId[c.carrilId].nombre} · {paso ? `${nombrePaso(paso.id)} (${personajes[paso.agenteId]?.nombre ?? paso.agenteId})` : ''} · paso {c.pasoActual + 1} de {ruta.length}
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{ width: `${((c.pasoActual + 1) / ruta.length) * 100}%`, background: color }} />
            </div>
          </div>
        );
      })}
      {!lista.length && <p className="py-3 text-center text-[11.5px] text-neutral-500">Ninguna corrida tiene un paso en esta área ahora.</p>}
    </div>
  );
}

function Historial({ areaId }: { areaId: AreaId }) {
  const actividad = useMundo((s) => s.actividad);
  const decisiones = useMundo((s) => s.decisiones);
  // Decisiones del área que salieron de la bandeja y sus hitos, juntos y por día (lo más reciente arriba).
  const entradas = useMemo(() => [
    ...decisiones.filter((d) => d.areaOrigenId === areaId && d.estado !== 'pendiente')
      .map((d) => ({ tipo: 'd' as const, id: d.id, fecha: d.resueltaEn ?? d.creada, d })),
    ...actividad.filter((a) => a.areaId === areaId).map((l) => ({ tipo: 'l' as const, id: l.id, fecha: l.fecha, l })),
  ].sort((a, b) => b.fecha.localeCompare(a.fecha)), [actividad, decisiones, areaId]);
  return (
    <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-3 text-[11.5px]">
      {agruparPorDia(entradas, (e) => e.fecha).map((g) => (
        <div key={g.dia} className="space-y-1">
          <SeparadorDia fecha={g.dia} />
          {g.items.map((e) => e.tipo === 'd' ? (
            <div key={e.id} className="rounded-lg bg-white/5 px-2 py-1.5 ring-1 ring-white/8">
              <span className="mr-1.5 font-mono text-[10px] text-neutral-500">{hora(e.fecha)}</span>
              <span className="font-semibold">{e.d.titulo}</span>
              <span className="text-neutral-400"> → {e.d.opciones.find((o) => o.id === e.d.eleccion)?.texto ?? e.d.resultado}</span>
            </div>
          ) : (
            <div key={e.id} className="flex gap-2"><span className="shrink-0 font-mono text-[10px] text-neutral-500">{hora(e.fecha)}</span><span className="text-neutral-300">{e.l.texto}</span></div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Pizarras y pantallas del área elegida; también se abren haciendo clic en ellas en la escena. */
function PanelesDelArea({ areaId }: { areaId: AreaId }) {
  const tableros = muebles.tableros.map((t, i) => ({ t, i })).filter(({ t }) => areaDe(t.pos) === areaId);
  if (!tableros.length) return null;
  return (
    // Una sola fila: los nombres largos se recortan para que el panel no crezca.
    <div className="flex items-center gap-1 px-3 pb-2">
      <span className="mr-0.5 shrink-0 text-[10px] text-neutral-500">Paneles:</span>
      {tableros.map(({ t, i }) => (
        <button key={i} title={t.titulo} onClick={() => useUi.getState().abrirTablero(i)}
          className="inline-flex min-w-0 items-center gap-1 rounded-md bg-white/6 px-1.5 py-0.5 text-[10.5px] text-neutral-200 ring-1 ring-white/10 hover:bg-white/12 hover:text-white">
          {t.tipo === 'pizarra' ? <StickyNote className="size-3 shrink-0" /> : <MonitorSmartphone className="size-3 shrink-0" />}
          <span className="truncate">{t.titulo}</span>
        </button>
      ))}
    </div>
  );
}

const PESTANAS: Record<Pestana, string> = {
  perfil: 'Coordinador', equipo: 'Equipo', corridas: 'Corridas', historial: 'Historial', envivo: 'En vivo',
};

export function SelectedPanel() {
  const personajeId = useUi((s) => s.personajeId);
  const areaId = useUi((s) => s.areaId);
  const pestana = useUi((s) => s.pestana);
  const chatAbierto = useUi((s) => s.chatAbierto);
  const p = useMundo((s) => (personajeId ? s.personajes[personajeId] : undefined));
  const area = useMundo((s) => s.areas.find((a) => a.id === (areaId ?? p?.areaId)));
  if (!p || !area) return null;
  const estado = ESTADO_PERSONAJE[p.estado];
  const conChat = chatAbierto && esCoordinador(p);
  // El panel de Johan lleva su historial de juntas: necesita el mismo alto que el chat.
  const alto = conChat || (!areaId && p.tipo === 'gerente');

  return (
    <Panel titulo={areaId ? 'Área seleccionada' : 'Personaje seleccionado'} className={cn(areaId ? 'min-h-[284px]' : 'min-h-[220px]', alto ? 'flex-[1.6]' : 'flex-1')}
      extra={<Button size="icon-xs" variant="ghost" className="text-neutral-400 hover:bg-white/10 hover:text-white" onClick={() => useUi.getState().cerrar()} aria-label="Cerrar"><X /></Button>}>
      <div className="flex items-center gap-2.5 px-3 pb-2">
        <Avatar a={p.apariencia} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[14px] font-bold">{p.nombre} <ChipModelo personaje={p} /></div>
          <div className="truncate text-[11px] text-neutral-400">{p.rol}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-neutral-400">
            <span className={cn('size-1.5 rounded-full', estado.color)} /> {estado.texto}
            <span className="ml-1"><EtiquetaArea areaId={area.id} corta /></span>
          </div>
        </div>
      </div>
      {areaId && <PanelesDelArea areaId={areaId} />}
      {areaId ? (
        <Tabs value={conChat ? 'perfil' : pestana} onValueChange={(v) => { useUi.getState().setPestana(v as Pestana); useUi.getState().setChat(false); }} className="flex min-h-0 flex-1 flex-col gap-2">
          <TabsList className="mx-3 h-7 w-auto bg-white/5">
            {Object.entries(PESTANAS).map(([t, nombre]) => (
              <TabsTrigger key={t} value={t} className="h-6 px-1 text-[11px] text-neutral-400 data-active:bg-white/15 data-active:text-white">
                {nombre}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="perfil" className="flex min-h-0 flex-1 flex-col">{conChat ? <Chat coordinadorId={p.id} /> : <Perfil p={p} conRegistro={false} />}</TabsContent>
          <TabsContent value="equipo" className="flex min-h-0 flex-1 flex-col"><Equipo areaId={area.id} /></TabsContent>
          <TabsContent value="corridas" className="flex min-h-0 flex-1 flex-col"><Corridas areaId={area.id} color={area.color} /></TabsContent>
          <TabsContent value="historial" className="flex min-h-0 flex-1 flex-col"><Historial areaId={area.id} /></TabsContent>
          <TabsContent value="envivo" className="flex min-h-0 flex-1 flex-col"><EnVivo areaId={area.id} /></TabsContent>
        </Tabs>
      ) : conChat ? <Chat coordinadorId={p.id} /> : <Perfil p={p} />}
    </Panel>
  );
}
