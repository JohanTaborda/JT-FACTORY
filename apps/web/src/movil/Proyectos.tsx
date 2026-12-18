// Proyectos desde el celular: la misma lista de la pantalla de Gerencia (proyectos en develop y
// corridas con PR abierto). "Ver app" arranca la vista previa con datos de ejemplo; cuando está
// lista, "Abrir la app" la abre en otra pestaña por Tailscale (puerto 8443).
import { useEffect, useState } from 'react';
import { Download, ExternalLink, Folder, GitPullRequest, MonitorPlay, Square } from 'lucide-react';
import { esRepoLocal, etiquetaRepo, nombreDeRepo, type ProyectoLocal } from '@jt/shared';
import { cn } from '@/lib/utils';
import { abrirVistaPrevia, cargarProyectos, cerrarVistaPrevia, traerProyecto } from '@/net/api';
import { useMundo } from '@/store/mundo';
import { useSinServidor } from '@/ui/conexion';
import { Vacio } from './AppMovil';
import { Pantalla } from './Pantalla';
import { urlVistaPrevia } from './vistaPrevia';

const BOTON = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-[14px] font-semibold disabled:opacity-50';

/** Puerto local de la vista previa, de la url que informa el servidor (http://localhost:5180). */
const puertoDe = (url?: string) => Number(url?.match(/:(\d+)/)?.[1] ?? 5180);

function FilaProyecto({ p, alError }: { p: ProyectoLocal; alError: (e: string | null) => void }) {
  const vista = useMundo((s) => s.vista);
  const sinServidor = useSinServidor();
  const [ocupado, setOcupado] = useState(false);
  const esta = vista.proyectoId === p.id && vista.estado !== 'apagada';
  const hacer = async (f: () => Promise<string | null>) => {
    setOcupado(true);
    alError(await f());
    setOcupado(false);
  };
  const nombre = nombreDeRepo(p.repo);
  return (
    <article className={cn('rounded-xl bg-white/5 p-3.5 ring-1', esta ? 'ring-sky-400/50' : 'ring-white/10')}>
      <div className="flex items-start gap-2.5">
        {p.tipo === 'corrida' ? <GitPullRequest className="mt-0.5 size-5 shrink-0 text-sky-300" /> : <Folder className="mt-0.5 size-5 shrink-0 text-amber-300" />}
        <div className="min-w-0 flex-1">
          <h3 className="text-[15.5px] font-semibold">
            {p.tipo === 'corrida' ? `${p.prNumero ? `PR #${p.prNumero}` : 'Rama local'} · ${nombre}` : etiquetaRepo(p.repo).replace(p.repo, nombre)}
          </h3>
          <p className="truncate text-[13px] text-neutral-400">{p.tipo === 'corrida' ? (p.titulo ?? 'Corrida') : p.commit ? `develop · ${p.commit.mensaje}` : 'develop'}</p>
          {p.enCarpeta && !p.modoEjemplo && <p className="mt-0.5 text-[13px] text-amber-300/90">Sin modo de ejemplo</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!p.enCarpeta && p.tipo === 'proyecto' && (
          <button className={cn(BOTON, 'bg-white/10 text-neutral-100')} disabled={ocupado || sinServidor} onClick={() => void hacer(() => traerProyecto(p.repo))}>
            <Download className="size-4" /> {esRepoLocal(p.repo) ? 'Traer de la carpeta' : 'Traer de GitHub'}
          </button>
        )}
        {p.enCarpeta && p.modoEjemplo && !esta && (
          <button className={cn(BOTON, 'bg-[#3D8BE0] text-white')} disabled={ocupado || sinServidor} onClick={() => void hacer(() => abrirVistaPrevia(p.id))}>
            <MonitorPlay className="size-4" /> Ver app
          </button>
        )}
        {esta && vista.estado === 'lista' && (
          // Un enlace, no window.open después de esperar: Safari solo abre pestañas desde un toque.
          <a className={cn(BOTON, 'bg-emerald-500 text-white')} href={urlVistaPrevia(location, puertoDe(vista.url))} target="_blank" rel="noreferrer">
            <ExternalLink className="size-4" /> Abrir la app
          </a>
        )}
        {esta && (
          <button className={cn(BOTON, 'bg-white/10 text-neutral-100')} disabled={ocupado} onClick={() => void hacer(cerrarVistaPrevia)}>
            <Square className="size-4" /> Detener
          </button>
        )}
      </div>
      {esta && vista.estado === 'arrancando' && <p className="mt-2 text-[13px] text-sky-300">Arrancando con datos de ejemplo… unos 20 segundos.</p>}
      {esta && vista.estado === 'error' && <p className="mt-2 text-[13px] text-amber-300">{vista.error ?? 'No se pudo arrancar.'}</p>}
      {esta && vista.estado === 'sin_modo' && <p className="mt-2 text-[13px] text-amber-300">Este proyecto no tiene modo de ejemplo.</p>}
    </article>
  );
}

export function ProyectosMovil() {
  const proyectos = useMundo((s) => s.proyectos);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  useEffect(() => { void cargarProyectos().then((e) => { setError(e); setCargando(false); }); }, []);
  const conPr = proyectos.filter((p) => p.tipo === 'corrida');
  const enDevelop = proyectos.filter((p) => p.tipo === 'proyecto');
  return (
    <Pantalla titulo="Proyectos">
      <p className="mb-3 text-[13.5px] leading-snug text-neutral-400">
        La app con datos de ejemplo, nunca con datos reales. Una a la vez; se detiene con Detener.
      </p>
      {error && <p className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-[13.5px] text-amber-200 ring-1 ring-amber-400/30">{error}</p>}
      <div className="flex flex-col gap-5">
        {conPr.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="text-[13px] font-semibold tracking-wide text-neutral-400 uppercase">Antes de fusionar</h2>
            {conPr.map((p) => <FilaProyecto key={p.id} p={p} alError={setError} />)}
          </section>
        )}
        {enDevelop.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="text-[13px] font-semibold tracking-wide text-neutral-400 uppercase">En develop</h2>
            {enDevelop.map((p) => <FilaProyecto key={p.id} p={p} alError={setError} />)}
          </section>
        )}
        {!cargando && !proyectos.length && !error && <Vacio>La fábrica todavía no sigue ningún proyecto.</Vacio>}
      </div>
    </Pantalla>
  );
}
