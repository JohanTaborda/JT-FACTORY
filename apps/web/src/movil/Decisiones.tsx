// Decisiones en el celular: la pantalla de inicio. La bandeja ordenada por Juan con tarjetas
// grandes (una desplegada a la vez) y el historial. Un aviso abre /?decision=<id>: esa tarjeta se
// despliega en cuanto llega (también después de iniciar sesión) y el parámetro se quita.
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { historialDecisiones, ordenarDecisiones, useMundo } from '@/store/mundo';
import { EntradaHistorial, Tarjeta } from '@/ui/DecisionCards';
import { agruparPorDia } from '@/ui/formato';
import { SeparadorDia } from '@/ui/SeparadorDia';
import { Vacio } from './AppMovil';
import { decisionDelEnlace } from './enlace';

export function Decisiones() {
  const decisiones = useMundo((s) => s.decisiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const pendientes = ordenarDecisiones(decisiones, hallazgos);
  const historial = historialDecisiones(decisiones);
  const [vista, setVista] = useState<'pendientes' | 'historial'>('pendientes');
  const [abierta, setAbierta] = useState<string | null>(null);
  const delEnlace = useRef(typeof location !== 'undefined' ? decisionDelEnlace(location.search) : null);

  useEffect(() => {
    const id = delEnlace.current;
    if (!id || !pendientes.some((d) => d.id === id)) return;
    delEnlace.current = null;
    setVista('pendientes');
    setAbierta(id);
    history.replaceState(history.state, '', location.pathname);
    requestAnimationFrame(() => document.getElementById(`decision-${id}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }, [pendientes]);

  const segmento = (id: typeof vista, texto: string, n?: number) => (
    <button onClick={() => setVista(id)} aria-pressed={vista === id}
      className={cn('h-10 flex-1 rounded-lg text-[14px] font-semibold', vista === id ? 'bg-white/15 text-white' : 'text-neutral-400')}>
      {texto}{n ? <span className="ml-1.5 text-red-300">{n}</span> : null}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-1 rounded-xl bg-white/5 p-1 ring-1 ring-white/8">
        {segmento('pendientes', 'Pendientes', pendientes.length)}
        {segmento('historial', 'Historial')}
      </div>
      {vista === 'pendientes' ? (
        <>
          {pendientes.length > 0 && <p className="text-[12.5px] text-neutral-500">Ordenadas por Juan: lo más urgente arriba.</p>}
          {pendientes.map((d) => (
            <Tarjeta key={d.id} d={d} grande abierta={abierta === d.id} alternar={() => setAbierta(abierta === d.id ? null : d.id)} />
          ))}
          {!pendientes.length && <Vacio>No hay nada pendiente. Juan te avisará cuando llegue algo.</Vacio>}
        </>
      ) : (
        <>
          {agruparPorDia(historial, (d) => d.resueltaEn).map((g) => (
            <div key={g.dia} className="flex flex-col gap-2">
              <SeparadorDia fecha={g.dia} fondo />
              {g.items.map((d) => <EntradaHistorial key={d.id} d={d} grande />)}
            </div>
          ))}
          {!historial.length && <Vacio>Todavía no hay decisiones resueltas, archivadas ni cerradas.</Vacio>}
        </>
      )}
    </div>
  );
}
