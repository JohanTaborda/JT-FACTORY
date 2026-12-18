// Pantalla de Proyectos de Gerencia, ampliada: a la izquierda los proyectos de la fábrica (la
// carpeta proyecto de cada repositorio, en develop, y las copias de las corridas con PR abierto);
// a la derecha la vista previa del elegido, con su modo de ejemplo. La vista previa corre en
// Docker en el PC, sin tokens ni variables de entorno: lo que se ve son datos de ejemplo.
// Hay una sola a la vez; al cerrar la ventana se detiene.
import { useEffect, useState, type ReactNode } from 'react';
import { Download, ExternalLink, Folder, GitPullRequest, Loader2, MonitorSmartphone, RotateCw, Square } from 'lucide-react';
import type { ProyectoLocal } from '@jt/shared';
import { esRepoLocal, etiquetaRepo, haceCuanto, nombreDeRepo } from '@jt/shared';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { abrirVistaPrevia, cargarProyectos, cerrarVistaPrevia, traerProyecto } from '@/net/api';
import { useMundo } from '@/store/mundo';
import { EtiquetaArea } from './DecisionCards';

const nombreCorto = nombreDeRepo;

function Fila({ p, activa, ocupado, alElegir, alTraer }: {
  p: ProyectoLocal; activa: boolean; ocupado: boolean; alElegir: () => void; alTraer: () => void;
}) {
  const sinCarpeta = p.tipo === 'proyecto' && !p.enCarpeta;
  return (
    <div className={cn('rounded-lg px-2.5 py-2 ring-1', activa ? 'bg-white/12 ring-white/30' : 'bg-white/4 ring-white/8')}>
      <button type="button" disabled={sinCarpeta || ocupado} onClick={alElegir}
        className="flex w-full items-start gap-2 text-left disabled:cursor-default">
        {p.tipo === 'corrida' ? <GitPullRequest className="mt-0.5 size-3.5 shrink-0 text-sky-300" /> : <Folder className="mt-0.5 size-3.5 shrink-0 text-amber-300" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-neutral-100">
            {p.tipo === 'corrida' ? `${p.prNumero ? `PR #${p.prNumero}` : 'Rama local'} · ${nombreCorto(p.repo)}` : etiquetaRepo(p.repo).replace(p.repo, nombreCorto(p.repo))}
          </span>
          <span className="block truncate text-[11px] text-neutral-400">
            {p.tipo === 'corrida'
              ? (p.titulo ?? `Corrida ${p.corridaId}`)
              : p.commit ? `develop · ${p.commit.sha} · ${haceCuanto(p.commit.fecha)}` : 'Todavía no está en la carpeta de la fábrica'}
          </span>
          {p.enCarpeta && !p.modoEjemplo && <span className="mt-0.5 block text-[10.5px] text-amber-300/90">Sin modo de ejemplo</span>}
        </span>
      </button>
      {sinCarpeta && (
        <button type="button" disabled={ocupado} onClick={alTraer}
          className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-white/8 px-2 py-0.5 text-[11px] text-neutral-200 ring-1 ring-white/12 hover:bg-white/14 disabled:opacity-50">
          <Download className="size-3" /> {esRepoLocal(p.repo) ? 'Traer de la carpeta' : 'Traer de GitHub'}
        </button>
      )}
    </div>
  );
}

/** El lado derecho: la app en un iframe, o lo que pasa mientras arranca, falla o no tiene modo de ejemplo. */
function Vista({ nombre }: { nombre: string | null }) {
  const vista = useMundo((s) => s.vista);
  const [recarga, setRecarga] = useState(0);
  if (vista.estado === 'lista' && vista.url) {
    return <iframe key={recarga + vista.url} title={`Vista previa de ${nombre ?? 'el proyecto'}`} src={vista.url}
      className="h-full w-full rounded-lg bg-white" onDoubleClick={() => setRecarga((n) => n + 1)} />;
  }
  const centro = (titulo: string, texto: string, salida?: string, icono?: ReactNode) => (
    <div className="flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-black/30 p-6 text-center ring-1 ring-white/8">
      {icono}
      <p className="text-[14px] font-medium text-neutral-100">{titulo}</p>
      <p className="max-w-[460px] text-[12.5px] text-neutral-400">{texto}</p>
      {salida && (
        <pre className="mt-2 max-h-[38vh] w-full max-w-[680px] overflow-auto rounded-md bg-black/50 p-3 text-left font-mono text-[10.5px] leading-snug whitespace-pre-wrap text-neutral-300">
          {salida}
        </pre>
      )}
    </div>
  );
  if (vista.estado === 'arrancando') {
    return centro(`Arrancando ${nombre ?? 'el proyecto'}…`, 'Docker instala las dependencias y levanta el modo de ejemplo. La primera vez puede tardar unos minutos.',
      vista.salida, <Loader2 className="size-6 animate-spin text-neutral-300" />);
  }
  if (vista.estado === 'error') return centro('La vista previa no arrancó', vista.error ?? 'Revisa la salida de Docker.', vista.salida);
  if (vista.estado === 'sin_modo') {
    return centro('Este proyecto no tiene modo de ejemplo',
      'No se arranca para no arriesgar que llame a datos o servicios reales. Para verlo aquí, su fabrica.json necesita "vistaPrevia" con el comando del modo de ejemplo; puedes pedirlo con un Ajuste.');
  }
  return centro('Elige un proyecto', 'La app se abre aquí con datos de ejemplo. Para verla con datos reales, ábrela por tu cuenta en su carpeta.',
    undefined, <MonitorSmartphone className="size-6 text-neutral-400" />);
}

export function ProyectosDialog({ abierto, alCerrar }: { abierto: boolean; alCerrar: () => void }) {
  const proyectos = useMundo((s) => s.proyectos);
  const vista = useMundo((s) => s.vista);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    setCargando(true);
    void cargarProyectos().then((e) => { setError(e); setCargando(false); });
  }, [abierto]);

  const activo = proyectos.find((p) => p.id === vista.proyectoId) ?? null;
  const nombre = activo ? (activo.tipo === 'corrida' ? `PR #${activo.prNumero} de ${nombreCorto(activo.repo)}` : nombreCorto(activo.repo)) : null;
  const encendida = vista.estado === 'arrancando' || vista.estado === 'lista';
  const enDevelop = proyectos.filter((p) => p.tipo === 'proyecto');
  const conPr = proyectos.filter((p) => p.tipo === 'corrida');

  const hacer = async (f: () => Promise<string | null>) => {
    setOcupado(true);
    setError(await f());
    setOcupado(false);
  };
  // Al abrir, el servidor trae develop: la lista se recarga para mostrar lo que hay ahora.
  const abrir = (id: string) => hacer(async () => (await abrirVistaPrevia(id)) ?? cargarProyectos());
  const cerrar = () => {
    // Al cerrar la ventana se detiene la vista previa: no queda un contenedor corriendo.
    if (vista.estado !== 'apagada') void cerrarVistaPrevia();
    alCerrar();
  };

  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && cerrar()}>
      <DialogContent onEscapeKeyDown={(e) => e.stopPropagation()}
        className="dark flex h-[88vh] max-w-[1280px] flex-col overflow-hidden border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[1280px]">
        <DialogHeader>
          <div className="flex items-center gap-2"><EtiquetaArea areaId="gerencia" /></div>
          <DialogTitle className="flex items-center gap-2 text-[17px]"><MonitorSmartphone className="size-4" />Proyectos</DialogTitle>
          <DialogDescription className="text-neutral-400">
            La app de cada proyecto con datos de ejemplo, en Docker y sin tokens. Una a la vez; se detiene al cerrar esta ventana.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 gap-3">
          <aside className="flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto pr-1">
            {cargando && !proyectos.length && <p className="text-[12px] text-neutral-400">Cargando…</p>}
            {!cargando && !proyectos.length && !error && (
              <p className="text-[12px] text-neutral-400">No hay repositorios en seguimiento. Agrégalos en GITHUB_REPOS del .env.</p>
            )}
            {!!enDevelop.length && (
              <section className="space-y-1.5">
                <h3 className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Proyectos (develop)</h3>
                {enDevelop.map((p) => (
                  <Fila key={p.id} p={p} activa={p.id === vista.proyectoId} ocupado={ocupado}
                    alElegir={() => void abrir(p.id)} alTraer={() => void hacer(() => traerProyecto(p.repo))} />
                ))}
              </section>
            )}
            {!!conPr.length && (
              <section className="space-y-1.5">
                <h3 className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Corridas con PR abierto</h3>
                {conPr.map((p) => (
                  <Fila key={p.id} p={p} activa={p.id === vista.proyectoId} ocupado={ocupado}
                    alElegir={() => void abrir(p.id)} alTraer={() => {}} />
                ))}
              </section>
            )}
          </aside>

          <section className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-neutral-300">
                {nombre ? <>Viendo <b className="text-neutral-100">{nombre}</b>{vista.url && vista.estado === 'lista' ? ` · ${vista.url}` : ''}</> : 'Ninguna vista previa abierta'}
              </span>
              {vista.estado === 'lista' && vista.url && (
                <a href={vista.url} target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md bg-white/8 px-2 py-1 text-[11.5px] ring-1 ring-white/12 hover:bg-white/14">
                  <ExternalLink className="size-3" /> Abrir en otra pestaña
                </a>
              )}
              {activo && (
                <button type="button" disabled={ocupado} onClick={() => void abrir(activo.id)}
                  className="inline-flex items-center gap-1 rounded-md bg-white/8 px-2 py-1 text-[11.5px] ring-1 ring-white/12 hover:bg-white/14 disabled:opacity-50">
                  <RotateCw className="size-3" /> Reiniciar
                </button>
              )}
              {encendida && (
                <button type="button" disabled={ocupado} onClick={() => void hacer(cerrarVistaPrevia)}
                  className="inline-flex items-center gap-1 rounded-md bg-white/8 px-2 py-1 text-[11.5px] ring-1 ring-white/12 hover:bg-white/14 disabled:opacity-50">
                  <Square className="size-3" /> Detener
                </button>
              )}
            </div>
            {error && <p className="rounded-md bg-red-500/15 px-2.5 py-1.5 text-[12px] text-red-200 ring-1 ring-red-400/30">{error}</p>}
            <div className="min-h-0 flex-1"><Vista nombre={nombre} /></div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
