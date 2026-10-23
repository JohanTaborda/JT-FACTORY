// Una conversación en solo lectura: el origen de una propuesta de la bandeja ("Ver la conversación").
// Se abre aunque la conversación ya esté cerrada; no llama a la IA.
import { useEffect, useState } from 'react';
import type { Conversacion } from '@jt/shared';
import { hora } from '@jt/shared';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { cargarConversacion } from '@/net/api';
import { TextoConPropuestas } from './chatComun';
import { fechaCorta } from './formato';

export function ConversacionDialog() {
  const id = useUi((s) => s.conversacionAbierta);
  const personajes = useMundo((s) => s.personajes);
  const areas = useMundo((s) => s.areas);
  const [c, setC] = useState<Conversacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!id) { setC(null); setError(null); return; }
    let vigente = true;
    void cargarConversacion(id).then((r) => {
      if (!vigente) return;
      if (r.ok) { setC(r.datos); setError(null); } else setError(r.error);
    });
    return () => { vigente = false; };
  }, [id]);
  const p = c ? personajes[c.coordinadorId] : undefined;
  const color = areas.find((a) => a.id === p?.areaId)?.color ?? '#999';
  const inicio = c?.mensajes[0]?.fecha;

  return (
    <Dialog open={!!id} onOpenChange={(v) => !v && useUi.getState().abrirConversacion(null)}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()}
        className="dark max-w-[680px] border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[680px]">
        <DialogHeader>
          <DialogTitle className="text-[16px]">Conversación con {p?.nombre ?? '…'}</DialogTitle>
          <DialogDescription className="text-neutral-400">
            {inicio ? `${fechaCorta(inicio)} · ${hora(inicio)} · ` : ''}Solo lectura: es la conversación donde nació la propuesta.
          </DialogDescription>
        </DialogHeader>
        {error && <p className="text-[12.5px] text-amber-300">{error}</p>}
        {c && (
          <div className="max-h-[64vh] space-y-2.5 overflow-y-auto pr-1">
            {c.mensajes.map((m, i) => {
              const deJohan = m.rol === 'gerente';
              return (
                <div key={i} className="text-[13.5px] leading-relaxed">
                  <span className="font-semibold" style={{ color: deJohan ? '#E0B43C' : color }}>{deJohan ? 'Johan' : p?.nombre}</span>
                  <span className="ml-1.5 text-[10.5px] text-neutral-500">{hora(m.fecha)}</span>
                  <p className="whitespace-pre-wrap text-neutral-100"><TextoConPropuestas texto={m.texto} /></p>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
