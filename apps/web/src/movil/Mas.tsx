// Más, en el celular: Conversar, Proyectos, el estado de las conexiones, avisos y música (llegan en
// la parte c), cerrar sesión y "Ver versión de PC".
import type { ReactNode } from 'react';
import { Bell, ChevronRight, FolderGit2, LogOut, MessagesSquare, Monitor, Music, Play, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { cerrarSesion } from '@/net/api';
import { cambiarDemostracion, DEMOSTRACION } from '@/net/modo';
import { useMundo } from '@/store/mundo';
import { CLAUDE, GITHUB } from '@/ui/Hud';
import { useMovil } from './estado';
import { preferirVistaPc } from './vista';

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
        <Fila icono={<Bell className="size-5" />} texto="Recibir avisos" detalle="Llega en la parte c de la fase 12" deshabilitada />
        <Fila icono={<Music className="size-5" />} texto="Música tranquila" detalle="Llega en la parte c de la fase 12" deshabilitada />
        <Fila icono={<Monitor className="size-5" />} texto="Ver versión de PC" detalle="Para volver: en la insignia del servidor" onClick={() => preferirVistaPc(true)} />
        {DEMOSTRACION
          ? <Fila icono={<X className="size-5" />} texto="Salir de la demostración" onClick={() => cambiarDemostracion(false)} />
          : <Fila icono={<LogOut className="size-5" />} texto="Cerrar sesión" onClick={() => void cerrarSesion()} />}
        {!DEMOSTRACION && conexion !== 'en_linea' && <Fila icono={<Play className="size-5" />} texto="Ver la demostración" detalle="Datos de ejemplo, sin servidor" onClick={() => cambiarDemostracion(true)} />}
      </Grupo>
    </div>
  );
}
