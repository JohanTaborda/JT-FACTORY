// Corridas en el celular: en curso (con su paso, quién trabaja y la barra de pasos), en cola y
// las que terminaron hoy. "Ver brief" abre el brief de la petición a pantalla completa.
import { FileText } from 'lucide-react';
import { etiquetaRepo, type Corrida } from '@jt/shared';
import { cn } from '@/lib/utils';
import { carrilPorId, numeroCorrida, pasoDe } from '@/carriles';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { EtiquetaArea } from '@/ui/DecisionCards';
import { ESTADO_CORRIDA } from '@/ui/formato';
import { Vacio } from './AppMovil';
import { gruposDeCorridas, progreso } from './gruposCorridas';

function TarjetaCorrida({ c }: { c: Corrida }) {
  const peticiones = useMundo((s) => s.peticiones);
  const titulo = useMundo((s) => s.peticiones.find((p) => p.id === c.peticionId)?.texto ?? s.hallazgos.find((h) => h.id === c.hallazgoId)?.titulo ?? '');
  const personajes = useMundo((s) => s.personajes);
  const p = progreso(c, peticiones);
  const paso = pasoDe(c, peticiones);
  const estado = ESTADO_CORRIDA[c.estado];
  const abierta = c.estado === 'en_curso' || c.estado === 'esperando_aprobacion';
  return (
    <article className="rounded-xl bg-white/5 p-3.5 ring-1 ring-white/10">
      <div className="flex items-center gap-2">
        {paso && abierta && <EtiquetaArea areaId={paso.areaId} corta />}
        <span className={cn('rounded px-2 py-0.5 text-[12px] font-bold', estado.clase)}>{estado.texto}</span>
      </div>
      <h3 className="mt-2 text-[16px] leading-snug font-semibold">{titulo || 'Corrida sin título'}</h3>
      <p className="mt-0.5 text-[13px] text-neutral-400">
        {numeroCorrida(c.id)} · {carrilPorId[c.carrilId]?.nombre ?? c.carrilId}{c.repo ? ` · ${etiquetaRepo(c.repo)}` : ''}
      </p>
      {abierta && (
        <>
          <p className="mt-2 text-[14px] text-neutral-200">
            Paso {p.paso} de {p.total}: <span className="font-semibold">{p.nombre}</span>
            {p.quien === 'johan' ? <span className="text-amber-300"> · te espera</span>
              : p.quien && personajes[p.quien] ? <span className="text-neutral-400"> · {personajes[p.quien].nombre}{c.estado === 'en_curso' ? ' trabajando' : ''}</span> : null}
          </p>
          <div className="mt-2 flex gap-1" aria-hidden>
            {Array.from({ length: p.total }, (_, i) => (
              <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < p.paso - 1 ? 'bg-emerald-400' : i === p.paso - 1 ? 'bg-sky-400' : 'bg-white/12')} />
            ))}
          </div>
        </>
      )}
      {c.estado === 'en_cola' && c.motivoEspera && <p className="mt-2 text-[13px] text-neutral-400">{c.motivoEspera}</p>}
      {c.error && abierta && <p className="mt-2 text-[13px] text-amber-300">{c.error}</p>}
      {c.peticionId && (
        <button onClick={() => useUi.getState().abrirBrief(c.peticionId!)}
          className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[14px] font-semibold text-[#8cc0f5] ring-1 ring-white/10">
          <FileText className="size-4" /> Ver brief
        </button>
      )}
    </article>
  );
}

function Grupo({ titulo, corridas }: { titulo: string; corridas: Corrida[] }) {
  if (!corridas.length) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-[13px] font-semibold tracking-wide text-neutral-400 uppercase">{titulo} · {corridas.length}</h2>
      {corridas.map((c) => <TarjetaCorrida key={c.id} c={c} />)}
    </section>
  );
}

export function Corridas() {
  const corridas = useMundo((s) => s.corridas);
  const g = gruposDeCorridas(corridas, new Date());
  if (!g.enCurso.length && !g.enCola.length && !g.terminadasHoy.length) {
    return <Vacio>No hay corridas en curso. Pídele algo a la oficina con el botón +.</Vacio>;
  }
  return (
    <div className="flex flex-col gap-5">
      <Grupo titulo="En marcha" corridas={g.enCurso} />
      <Grupo titulo="En cola" corridas={g.enCola} />
      <Grupo titulo="Terminadas hoy" corridas={g.terminadasHoy} />
    </div>
  );
}
