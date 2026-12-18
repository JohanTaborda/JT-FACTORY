// Más, en el celular: Conversar, Proyectos, el estado de las conexiones, avisos, música y cerrar
// sesión.
import { useState, type ReactNode } from 'react';
import { Bell, ChevronRight, FolderGit2, LogOut, MessagesSquare, Music, Play, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cerrarSesion } from '@/net/api';
import { cambiarDemostracion, DEMOSTRACION } from '@/net/modo';
import { useMundo } from '@/store/mundo';
import { CLAUDE, GITHUB } from '@/ui/Hud';
import { useMovil } from './estado';
import { PISTAS, useMusica } from '@/musica';
import { activarAvisos, avisosDisponibles, desactivarAvisos, useAvisos } from '@/net/avisos';

function Fila({ icono, texto, detalle, onClick, deshabilitada }: { icono: ReactNode; texto: string; detalle?: string; onClick?: () => void; deshabilitada?: boolean }) {
  return (
    <button onClick={onClick} disabled={deshabilitada}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left disabled:opacity-50">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/8 text-neutral-200">{icono}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-semibold">{texto}</span>
        {detalle && <span className="block text-[13px] text-neutral-400">{detalle}</span>}
      </span>
      {onClick && !deshabilitada && <ChevronRight className="size-5 shrink-0 text-neutral-500" />}
    </button>
  );
}

const Grupo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-1.5 px-1 text-[13px] font-semibold tracking-wide text-neutral-400 uppercase">{titulo}</h2>
    <div className="divide-y divide-white/8 overflow-hidden rounded-xl bg-white/5 ring-1 ring-white/8">{children}</div>
  </section>
);

function Conexion({ nombre, estado, mal }: { nombre: string; estado: string; mal: boolean }) {
  return (
    <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
      <span className="text-[15px]">{nombre}</span>
      <span className={cn('flex items-center gap-1.5 text-[13.5px] font-semibold', mal ? 'text-red-300' : 'text-emerald-300')}>
        <span className={cn('size-2 rounded-full', mal ? 'bg-red-400' : 'bg-emerald-400')} /> {estado}
      </span>
    </div>
  );
}

/** Interruptor visual compartido por avisos y música. */
const Interruptor = ({ on }: { on: boolean }) => (
  <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-emerald-500' : 'bg-white/15')}>
    <span className={cn('absolute top-0.5 size-6 rounded-full bg-white transition-all', on ? 'left-[22px]' : 'left-0.5')} />
  </span>
);

function FilaAvisos() {
  const activos = useAvisos((s) => s.activos);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const estado = DEMOSTRACION ? 'demo' : avisosDisponibles();
  const detalle = estado === 'demo' ? 'No disponible en la demostración'
    : estado === 'instalar' ? 'Primero agrega la oficina a la pantalla de inicio: Compartir → Agregar a inicio'
    : estado === 'no' ? 'Este navegador no puede recibir avisos'
    : activos ? 'Te aviso cuando algo te espera' : 'PRs, preguntas del brief y corridas detenidas';
  const alternar = async () => {
    setOcupado(true);
    setError(null);
    if (activos) await desactivarAvisos();
    else setError(await activarAvisos());
    setOcupado(false);
  };
  return (
    <div>
      <button role="switch" aria-checked={activos} disabled={estado !== 'si' || ocupado} onClick={() => void alternar()}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left disabled:opacity-60">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/8 text-neutral-200"><Bell className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15.5px] font-semibold">Recibir avisos</span>
          <span className="block text-[13px] leading-snug text-neutral-400">{detalle}</span>
        </span>
        {estado === 'si' && <Interruptor on={activos} />}
      </button>
      {error && <p className="px-4 pb-3 text-[13px] text-amber-300">{error}</p>}
    </div>
  );
}

function FilaMusica() {
  const sonando = useMusica((s) => s.sonando);
  const prendida = useMusica((s) => s.prendida);
  const pista = useMusica((s) => s.pista);
  const detalle = sonando && pista !== null ? PISTAS[pista].titulo : prendida ? 'Toca para reanudarla' : 'Piano tranquilo, de dominio público';
  return (
    <button data-musica role="switch" aria-checked={sonando} onClick={() => useMusica.getState().alternar()}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/8 text-neutral-200"><Music className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-semibold">Música tranquila</span>
        <span className="block truncate text-[13px] text-neutral-400">{detalle}</span>
      </span>
      <Interruptor on={sonando} />
    </button>
  );
}

export function Mas() {
  const conexion = useMundo((s) => s.conexion);
  const servidor = useMundo((s) => s.servidor);
  const abrir = useMovil.getState().abrir;
  return (
    <div className="flex flex-col gap-5">
      <Grupo titulo="Oficina">
        <Fila icono={<MessagesSquare className="size-5" />} texto="Conversar" detalle="Chat con los coordinadores" onClick={() => abrir('conversar')} />
        <Fila icono={<FolderGit2 className="size-5" />} texto="Proyectos" detalle="Ver una app con datos de ejemplo" onClick={() => abrir('proyectos')} />
      </Grupo>
      {!DEMOSTRACION && (
        <Grupo titulo="Conexión">
          <Conexion nombre="Servidor" estado={conexion === 'en_linea' ? 'En línea' : 'Sin conexión'} mal={conexion !== 'en_linea'} />
          <Conexion nombre="GitHub" estado={GITHUB[servidor.github]} mal={servidor.github !== 'ok' && servidor.github !== 'revisando'} />
          <Conexion nombre="Claude" estado={servidor.claude ? CLAUDE[servidor.claude] : 'Sin dato'} mal={servidor.claude === 'invalido' || servidor.claude === 'api_key' || servidor.claude === 'sin_token'} />
        </Grupo>
      )}
      <Grupo titulo="Este celular">
        <FilaAvisos />
        <FilaMusica />
        {DEMOSTRACION
          ? <Fila icono={<X className="size-5" />} texto="Salir de la demostración" onClick={() => cambiarDemostracion(false)} />
          : <Fila icono={<LogOut className="size-5" />} texto="Cerrar sesión" onClick={() => void cerrarSesion()} />}
        {!DEMOSTRACION && conexion !== 'en_linea' && <Fila icono={<Play className="size-5" />} texto="Ver la demostración" detalle="Datos de ejemplo, sin servidor" onClick={() => cambiarDemostracion(true)} />}
      </Grupo>
    </div>
  );
}
