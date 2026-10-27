// Menú para convocar una junta: los 13 coordinadores con su figura, nombre, área y una
// casilla; tema opcional. Máximo 9 (la mesa tiene 10 asientos y uno es de Johan).
import { useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { convocarJunta, MAX_PARTICIPANTES } from '@/net/api';
import { Avatar } from './Avatar';
import { EtiquetaArea } from './DecisionCards';
import { SIN_SERVIDOR, useSinServidor } from './conexion';

export function MeetingMenu() {
  const abierto = useUi((s) => s.menuJunta);
  const areas = useMundo((s) => s.areas);
  const personajes = useMundo((s) => s.personajes);
  const activa = useMundo((s) => !!s.junta && s.junta.estado !== 'terminada');
  const sinServidor = useSinServidor();
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [tema, setTema] = useState('');

  // Coordinadores (en el orden de las áreas) y después los especialistas.
  const coordinadores = useMemo(() => [
    ...areas.filter((a) => a.coordinadorId).map((a) => personajes[a.coordinadorId!]).filter(Boolean),
    ...Object.values(personajes).filter((p) => p.tipo === 'especialista'),
  ], [areas, personajes]);

  const cerrar = () => useUi.getState().setMenuJunta(false);
  const alternar = (id: string) =>
    setElegidos((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : xs.length < MAX_PARTICIPANTES ? [...xs, id] : xs));

  const convocar = () => {
    convocarJunta(elegidos, tema);
    setElegidos([]);
    setTema('');
    cerrar();
    useUi.getState().cerrar();
    useUi.getState().enfocar({ tipo: 'sala' });
  };

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()} className="dark max-w-[560px] border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Users className="size-4" /> Convocar a la sala de juntas</DialogTitle>
          <DialogDescription className="text-neutral-400">
            Elige hasta {MAX_PARTICIPANTES} coordinadores y especialistas. Tú te sientas en la cabecera; los demás siguen trabajando.
          </DialogDescription>
        </DialogHeader>

        {activa ? (
          <p className="rounded-lg bg-amber-500/10 p-3 text-[12.5px] text-amber-200 ring-1 ring-amber-400/30">
            Ya hay una junta en curso. Termínala desde el panel de la derecha para convocar otra.
          </p>
        ) : (
          <>
            <div className="grid max-h-[46vh] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {coordinadores.map((c) => {
                const marcado = elegidos.includes(c.id);
                const lleno = !marcado && elegidos.length >= MAX_PARTICIPANTES;
                return (
                  <label key={c.id}
                    className={cn('flex cursor-pointer items-center gap-2 rounded-lg p-1.5 ring-1 transition-colors',
                      marcado ? 'bg-white/10 ring-white/30' : 'ring-white/8 hover:bg-white/5', lleno && 'cursor-not-allowed opacity-50')}>
                    <Checkbox checked={marcado} disabled={lleno} onCheckedChange={() => alternar(c.id)} />
                    <Avatar a={c.apariencia} tam={30} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1 truncate">
                        <span className="text-[12.5px] font-semibold">{c.nombre}</span>
                        <span className="text-[10px] text-neutral-500">{c.tipo === 'especialista' ? 'especialista' : 'coordinador'}</span>
                      </span>
                      <EtiquetaArea areaId={c.areaId} corta />
                    </span>
                  </label>
                );
              })}
            </div>
            <Input value={tema} onChange={(e) => setTema(e.target.value)} onKeyDown={(e) => e.stopPropagation()}
              placeholder="Tema de la junta (opcional)" className="border-white/10 bg-white/5 text-[12.5px]" />
          </>
        )}

        <DialogFooter className="items-center gap-2 border-white/10 bg-transparent sm:justify-between">
          <span className="text-[11.5px] text-neutral-400">{activa ? '' : `${elegidos.length} de ${MAX_PARTICIPANTES} elegidos`}</span>
          <div className="flex gap-2">
            <Button variant="ghost" className="text-neutral-300 hover:bg-white/10 hover:text-white" onClick={cerrar}>Cancelar</Button>
            {!activa && (
              <Button className="bg-emerald-500 text-white hover:bg-emerald-400" disabled={!elegidos.length || sinServidor}
                title={sinServidor ? SIN_SERVIDOR : undefined} onClick={convocar}>
                Convocar
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
