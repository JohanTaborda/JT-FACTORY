// "Pedirle algo a la oficina": el carril (con la ruta que va a seguir siempre visible), el
// repositorio de GitHub o ZIP del proyecto y archivos de apoyo (con botón o arrastrando). Sin carril
// elegido, se muestra el sugerido y Juan decide al armar el brief.
//
// Los repositorios son los que sigue la fábrica (GITHUB_REPOS). Con el servidor, los adjuntos se suben
// al enviar (hasta 5, de 10 MB cada uno y 25 MB en total: imágenes, PDF y texto) y Juan y las áreas
// los leen en la copia de la corrida; los archivos del PC no se modifican. El ZIP del proyecto se importa
// en un repositorio vacío. En el modo Demostración solo se muestran las fichas, con los datos de ejemplo.
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FileArchive, FolderGit2, GitBranch, Lightbulb, Paperclip, Send, Upload, X } from 'lucide-react';
import { esRepoLocal, etiquetaRepo, type ArchivoAdjunto, type CarrilId, type Peticion } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { AREA_CARRIL, CARRILES_PEDIDO, carrilPorId, nombrePaso, rutaBase } from '@/carriles';
import { agregarCarpetaLocal, carrilParaTexto, enviarPedido, resolverDecision } from '@/net/api';
import { DEMOSTRACION, faseDe } from '@/net/modo';
import { SIN_SERVIDOR, useSinServidor } from './conexion';
import { Panel } from './Panel';

/** El valor del selector que abre «Agregar una carpeta local…». */
const LOCAL_NUEVA = '__carpeta_local__';

/** Carriles que trabajan sobre un repositorio. */
const CON_CODIGO: CarrilId[] = ['nueva_funcion', 'ajuste', 'correccion'];

/**
 * La ruta del carril en palabras: cada paso con quién lo hace. Las partes de Desarrollo de Nueva
 * función se juntan en una, porque las elige el plan de Asley.
 */
function rutaEnPalabras(carrilId: CarrilId, nombres: Record<string, string>): string[] {
  const pasos: string[] = [];
  for (const p of rutaBase(carrilId)) {
    const desarrollo = /-(datos|backend|frontend)$/.test(p.id);
    const texto = p.agenteId === 'johan' ? (p.id.endsWith('-fusion') ? 'Fusión (tú)' : 'Tu aprobación')
      : desarrollo ? 'Desarrollo según el plan'
      : /-fix$/.test(p.id) ? 'Corrección (Desarrollo)'
      : /-impl$/.test(p.id) ? 'Prueba y código (Desarrollo)'
      : `${nombrePaso(p.id)} (${nombres[p.agenteId] ?? p.agenteId})`;
    if (pasos.at(-1) !== texto) pasos.push(texto);
  }
  return pasos;
}

const EJEMPLO: Record<CarrilId, string> = {
  nueva_funcion: 'Necesito una página para Delta Airlines, ya que tiene problemas para gestionar ausencias.',
  ajuste: 'El botón de pagar no se ve en móviles',
  correccion: 'El contador del carrito no cambia cuando lo vacío',
  investigar: 'Qué está haciendo la competencia con IA',
  campana: 'Campaña de regreso a clases',
};

type Ficha = ArchivoAdjunto & { id: string; archivo?: File };

const MB = 1024 * 1024;
/** Lo que acepta el servidor (se revisa también allí, por el contenido). */
const ACEPTA = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,.txt,.md,.markdown,.csv,.json,.log,.yml,.yaml,.xml,.html,.css,.js,.jsx,.ts,.tsx,.sql';
const EXT_ACEPTADAS = /\.(png|jpe?g|gif|webp|pdf|txt|md|markdown|csv|json|log|ya?ml|xml|html|css|jsx?|tsx?|sql)$/i;

/** El primer problema de los adjuntos, dicho para Johan; null si caben. */
function problemaAdjuntos(xs: Ficha[]): string | null {
  if (xs.length > 5) return 'Puedes adjuntar máximo 5 archivos por pedido.';
  for (const x of xs) {
    if (!EXT_ACEPTADAS.test(x.nombre)) return `«${x.nombre}» no se puede adjuntar: solo imágenes, PDF y texto.`;
    if (x.tamano > 10 * MB) return `«${x.nombre}» pesa más de 10 MB, el máximo por archivo.`;
  }
  if (xs.reduce((s, x) => s + x.tamano, 0) > 25 * MB) return 'Los adjuntos pasan de 25 MB en total, el máximo por pedido.';
  return null;
}

export const tamanoLegible = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${(b / 1024).toFixed(1)} KB` : b < 1024 ** 3 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`;

const tipoLegible = (nombre: string, tipo: string) => {
  const ext = nombre.includes('.') ? nombre.split('.').pop()!.toUpperCase() : '';
  return ext || tipo.split('/').pop()?.toUpperCase() || 'Archivo';
};

/** Solo metadatos: nombre, tipo y tamaño. `File` no carga el contenido hasta que se lee. */
const aFicha = (f: File): Ficha => ({
  id: `${f.name}-${f.size}-${f.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
  nombre: f.name, tipo: f.type || tipoLegible(f.name, ''), tamano: f.size, archivo: f,
});

function FichaAdjunto({ ficha, icono, onQuitar }: { ficha: Ficha; icono: 'zip' | 'archivo'; onQuitar: () => void }) {
  return (
    <div className="flex items-center gap-1.5 rounded-md bg-white/6 py-1 pr-1 pl-1.5 ring-1 ring-white/10">
      {icono === 'zip' ? <FileArchive className="size-3.5 shrink-0 text-amber-300" /> : <Paperclip className="size-3.5 shrink-0 text-neutral-400" />}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[11.5px] font-medium text-neutral-100">{ficha.nombre}</div>
        <div className="truncate text-[10px] text-neutral-500">
          {icono === 'zip' ? 'Proyecto en ZIP · ' : ''}{tipoLegible(ficha.nombre, ficha.tipo)} · {tamanoLegible(ficha.tamano)}
        </div>
      </div>
      <button className="grid size-5 shrink-0 place-items-center rounded text-neutral-400 hover:bg-white/10 hover:text-white" onClick={onQuitar} aria-label={`Quitar ${ficha.nombre}`}>
        <X className="size-3" />
      </button>
    </div>
  );
}

/** La caja de pedido del PC: el formulario dentro de su panel. */
export const RequestBox = () => <FormularioPedido />;

/** En el PC va en su panel; en el celular, suelto dentro de la pantalla «Pedirle algo». */
function Marco({ movil, children }: { movil: boolean; children: ReactNode }) {
  return movil
    ? <div className="relative">{children}</div>
    : <Panel titulo="Pedirle algo a la oficina" className="relative shrink-0">{children}</Panel>;
}

/**
 * El formulario de pedido. `movil`: controles de 44 px, sin «Agregar una carpeta local…» ni el ZIP
 * (las carpetas ya registradas sí salen en la lista) y Enter no envía. `alEnviar` corre después de
 * abrir el brief.
 */
export function FormularioPedido({ movil = false, alEnviar }: { movil?: boolean; alEnviar?: () => void }) {
  const repos = useMundo((s) => s.repos);
  const sinServidor = useSinServidor();
  const [texto, setTexto] = useState('');
  const [carril, setCarril] = useState<CarrilId | null>(null);
  const [repo, setRepo] = useState('');
  /** «Carpeta local…»: la ruta que escribe Johan, mientras se registra y el motivo si no sirve. */
  const [rutaLocal, setRutaLocal] = useState<string | null>(null);
  const [registrando, setRegistrando] = useState(false);
  const [errorRuta, setErrorRuta] = useState<string | null>(null);
  const carpetasLocales = !faseDe('peticiones') && !movil;
  const [zip, setZip] = useState<Ficha | null>(null);
  const [archivos, setArchivos] = useState<Ficha[]>([]);
  const [revisar, setRevisar] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Pedir a la oficina" desde una propuesta: el texto llega escrito y la propuesta se cierra al enviar.
  const propuesta = useUi((s) => s.propuestaAPedir);
  useEffect(() => {
    if (!propuesta) return;
    setTexto(propuesta.texto);
    setError(null);
  }, [propuesta]);
  const faseAdjuntos = faseDe('adjuntos');
  const avisoAdjuntos = faseAdjuntos ? `Los adjuntos se conectan al final de la fase ${faseAdjuntos}` : undefined;
  const faseZip = faseDe('zip');
  const avisoZip = faseZip ? `El ZIP del proyecto se conecta al final de la fase ${faseZip} (parte 5c)` : undefined;
  const problema = problemaAdjuntos(archivos);
  const inputArchivos = useRef<HTMLInputElement>(null);
  const inputZip = useRef<HTMLInputElement>(null);

  const carrilFinal = carril ?? carrilParaTexto(texto, 'nuevo');
  const modo: Peticion['modo'] = carrilFinal === 'ajuste' ? 'ajuste' : 'nuevo';
  const area = useMundo((s) => s.areas.find((a) => a.id === AREA_CARRIL[carrilFinal]));
  const personajes = useMundo((s) => s.personajes);
  const ruta = rutaEnPalabras(carrilFinal, Object.fromEntries(Object.entries(personajes).map(([id, p]) => [id, p.nombre])));

  // Se copian las fichas antes de limpiar el input: un FileList se vacía al reiniciar su valor.
  const agregarArchivos = (lista: FileList | File[]) => {
    const nuevas = Array.from(lista).map(aFicha);
    setArchivos((xs) => [...xs, ...nuevas]);
  };

  const alSoltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastrando(false);
    if (faseAdjuntos) return;
    const sueltos = Array.from(e.dataTransfer.files);
    const zipSuelto = sueltos.find((f) => f.name.toLowerCase().endsWith('.zip'));
    if (zipSuelto && faseZip) setError(`${avisoZip}.`);
    else if (zipSuelto) { setZip(aFicha(zipSuelto)); if (!carril && DEMOSTRACION) setCarril('ajuste'); }
    agregarArchivos(sueltos.filter((f) => f !== zipSuelto));
  };

  // Los carriles que cambian código necesitan saber en qué repositorio (o, en Demostración, el ZIP).
  const conCodigo = CON_CODIGO.includes(carrilFinal);
  const faltaRepo = conCodigo && !repo && !(zip && DEMOSTRACION);
  const avisoRepo = modo === 'ajuste' ? 'Elige el repositorio que hay que ajustar' : 'Elige el repositorio: una app existente o uno vacío que creaste en GitHub (con README y develop)';

  const enviar = async () => {
    if (!texto.trim() || faltaRepo || enviando || problema) return;
    setEnviando(true);
    setError(null);
    const r = await enviarPedido({
      texto, carrilId: carrilFinal, elegido: !!carril, modo, revisar,
      repo: conCodigo && repo ? repo : undefined,
      zip: conCodigo && zip ? { nombre: zip.nombre, tipo: zip.tipo, tamano: zip.tamano } : undefined,
      subirZip: conCodigo && zip?.archivo && !DEMOSTRACION ? zip.archivo : undefined,
      archivos: archivos.map(({ id: _id, archivo: _archivo, ...a }) => a),
      subir: archivos.flatMap((a) => (a.archivo ? [a.archivo] : [])),
    });
    setEnviando(false);
    if ('error' in r) { setError(r.error); return; }
    if (propuesta) {
      useUi.getState().pedirDesdePropuesta(null);
      const fallo = await resolverDecision(propuesta.decisionId, propuesta.opcionId, r.id);
      if (fallo) setError(`La petición se envió, pero la propuesta sigue en la bandeja: ${fallo}`);
    }
    useUi.getState().abrirBrief(r.id);
    alEnviar?.();
    setTexto('');
    setCarril(null);
    setArchivos([]);
    setZip(null);
    setRepo('');
    setRutaLocal(null);
  };

  return (
    <Marco movil={movil}>
      <div
        className={movil ? '' : 'px-3 pb-3'}
        onDragOver={(e) => { e.preventDefault(); if (!faseAdjuntos) setArrastrando(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setArrastrando(false); }}
        onDrop={alSoltar}
      >
        {/* El carril decide la ruta. Sin botón elegido, el sugerido va marcado y Juan decide al enviar. */}
        <div className={cn('mb-1.5 flex flex-wrap gap-1', movil && 'mb-3 gap-2')}>
          {CARRILES_PEDIDO.map((c) => {
            // RevOps y Administración no participan en las corridas por ahora: sus carriles están en pausa.
            const enPausa = carrilPorId[c].activo === false;
            const sugerido = !carril && c === carrilFinal;
            if (movil && enPausa) return null;
            return (
              <Button key={c} size="sm" variant="ghost" disabled={enPausa}
                title={enPausa ? 'En pausa: RevOps y Administración no participan en las corridas por ahora' : undefined}
                className={cn('h-6 px-2 text-[11px] ring-1 disabled:opacity-40', movil && 'h-11 px-4 text-[14px]',
                  carril === c ? 'bg-white text-neutral-900 ring-white hover:bg-white/90' : sugerido ? 'text-white ring-0 border border-dashed border-white/45 hover:bg-white/10' : 'text-neutral-300 ring-white/10 hover:bg-white/10 hover:text-white')}
                onClick={() => {
                  setCarril(carril === c ? null : c);
                  if (!texto.trim()) setTexto(EJEMPLO[c]);
                }}>
                {carrilPorId[c].nombre}{enPausa && <span className="text-[9.5px] text-neutral-500">· en pausa</span>}
              </Button>
            );
          })}
        </div>
        <div className={cn('mb-2 rounded-md bg-white/5 px-2 py-1.5 text-[10.5px] leading-snug text-neutral-400 ring-1 ring-white/8', movil && 'mb-3 rounded-lg px-3 py-2.5 text-[13px]')}>
          <div className={cn('flex flex-wrap items-center gap-1 text-[11px]', movil && 'text-[14px]')}>
            <span className="font-semibold text-neutral-100">{carrilPorId[carrilFinal].nombre}</span>
            {area && (
              <>
                → va a
                <span className="inline-flex items-center gap-1 font-semibold text-neutral-100">
                  <span className="size-2 rounded-full" style={{ background: area.color }} />
                  {area.nombre}
                </span>
              </>
            )}
            {!carril && <span className="text-[10px] text-neutral-500">· sugerido, Juan decide al enviar</span>}
          </div>
          <div className="mt-0.5">{ruta.join(' → ')}</div>
        </div>

        {conCodigo && (
          <div className="mb-1.5 space-y-1.5">
            <label className={cn('flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1 ring-1 ring-white/10', movil && 'h-12 rounded-lg px-3')}>
              <GitBranch className="size-3.5 shrink-0 text-neutral-400" />
              <select value={rutaLocal !== null ? LOCAL_NUEVA : repo} disabled={!!zip && DEMOSTRACION}
                onChange={(e) => {
                  if (e.target.value === LOCAL_NUEVA) { setRutaLocal(''); setErrorRuta(null); return; }
                  setRutaLocal(null);
                  setRepo(e.target.value);
                }}
                className="min-w-0 flex-1 bg-transparent text-[11.5px] text-neutral-100 outline-none disabled:opacity-50 [&>option]:bg-neutral-900">
                <option value="">{modo === 'ajuste' ? 'Elige un repositorio de GitHub…' : 'Elige el repositorio donde va (existente o vacío)…'}</option>
                {repos.map((r) => <option key={r} value={r}>{etiquetaRepo(r)}</option>)}
                {carpetasLocales && <option value={LOCAL_NUEVA}>Agregar una carpeta local…</option>}
              </select>
            </label>
            {rutaLocal !== null && (
              <div className="space-y-1 rounded-md bg-white/5 px-2 py-1.5 ring-1 ring-white/10">
                <div className="flex items-center gap-1.5">
                  <FolderGit2 className="size-3.5 shrink-0 text-neutral-400" />
                  <input value={rutaLocal} onChange={(e) => { setRutaLocal(e.target.value); setErrorRuta(null); }} autoFocus
                    placeholder="Ruta completa, por ejemplo C:\Users\Johan\mi-app"
                    className="min-w-0 flex-1 bg-transparent text-[11.5px] text-neutral-100 outline-none placeholder:text-neutral-500" />
                  <Button size="sm" variant="secondary" className="h-6 px-2 text-[11px]" disabled={!rutaLocal.trim() || registrando}
                    onClick={async () => {
                      setRegistrando(true);
                      const r = await agregarCarpetaLocal(rutaLocal);
                      setRegistrando(false);
                      if ('error' in r) { setErrorRuta(r.error); return; }
                      setRepo(r.repo);
                      setRutaLocal(null);
                    }}>
                    {registrando ? 'Revisando…' : 'Agregar'}
                  </Button>
                </div>
                <div className="text-[10.5px] text-neutral-400">
                  La raíz de un repositorio Git con la rama develop. La fábrica no toca tus archivos: te deja una rama nueva para que la fusiones tú.
                </div>
                {errorRuta && <div className="text-[10.5px] text-amber-200/90">{errorRuta}</div>}
              </div>
            )}
            {repos.length === 0 && !faseDe('peticiones') && (
              <div className="text-[10.5px] text-amber-200/80">La fábrica no sigue ningún repositorio todavía: revisa GITHUB_TOKEN y GITHUB_REPOS.</div>
            )}
            {movil || (DEMOSTRACION && modo !== 'ajuste') || esRepoLocal(repo) ? null : zip ? (
              <div className="space-y-1">
                <FichaAdjunto ficha={zip} icono="zip" onQuitar={() => setZip(null)} />
                {!DEMOSTRACION && (
                  <div className="text-[10.5px] text-neutral-400">
                    Se importa al repositorio elegido, que debe estar vacío (README y develop), por un PR sin node_modules ni .env. Al fusionarlo, la corrida sigue sola.
                  </div>
                )}
              </div>
            ) : (
              <button onClick={() => inputZip.current?.click()} disabled={!!faseZip} title={avisoZip}
                className="text-[10.5px] text-neutral-400 underline-offset-2 hover:text-white hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline">
                {DEMOSTRACION ? '¿No está en GitHub? Sube un ZIP del proyecto' : '¿El repositorio está vacío? Importa un ZIP del proyecto'}
              </button>
            )}
            <input ref={inputZip} type="file" accept=".zip,application/zip" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) { setZip(aFicha(f)); if (DEMOSTRACION) setRepo(''); } e.target.value = ''; }} />
          </div>
        )}

        {propuesta && (
          <div className={cn('mb-1.5 flex items-center gap-1.5 rounded-md bg-amber-400/10 px-2 py-1 text-[11px] text-amber-100 ring-1 ring-amber-300/30', movil && 'mb-3 py-2 text-[13px]')}>
            <Lightbulb className="size-3.5 shrink-0 text-amber-300" />
            <span className={cn('min-w-0 flex-1', !movil && 'truncate')}>Desde la propuesta{propuesta.autor ? ` de ${propuesta.autor}` : ''}. Al enviar, se cierra en la bandeja.</span>
            <button onClick={() => useUi.getState().pedirDesdePropuesta(null)} aria-label="Quitar la propuesta" title="Ya no viene de la propuesta (el texto se queda)"
              className={cn('rounded p-0.5 text-amber-200 hover:bg-white/10', movil && 'p-2')}><X className="size-3.5" /></button>
          </div>
        )}
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (!movil && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar(); } e.stopPropagation(); }}
          placeholder={modo === 'ajuste' ? 'Ej.: El botón de pagar no se ve en móviles' : 'Ej.: Necesito una página para Delta Airlines…'}
          className={cn('min-h-[48px] max-h-[35vh] resize-none overflow-y-auto border-white/10 bg-white/5 text-[12.5px] text-neutral-100 placeholder:text-neutral-500', movil && 'min-h-[140px] max-h-[50vh] rounded-lg')}
        />

        <div className={cn('mt-1.5 flex items-center gap-1.5', movil && 'mt-3 flex-wrap gap-2')}>
          <Button size="xs" variant="ghost" className={cn('h-6 text-[11px] text-neutral-300 ring-1 ring-white/10 hover:bg-white/10 hover:text-white', movil && 'h-11 px-4 text-[14px]')} disabled={!!faseAdjuntos} title={avisoAdjuntos} onClick={() => inputArchivos.current?.click()}>
            <Paperclip /> {movil ? 'Adjuntar foto o archivo' : 'Adjuntar'}
          </Button>
          <span className={cn('text-[10px] text-neutral-500', movil && 'text-[12.5px]')}>{faseAdjuntos ? `llegan al final de la fase ${faseAdjuntos}` : movil ? 'fotos, capturas, PDF o texto (hasta 5, 10 MB c/u)' : 'capturas, PDF o texto (hasta 5, 10 MB c/u); o arrástralos aquí'}</span>
          <input ref={inputArchivos} type="file" multiple hidden accept={ACEPTA} onChange={(e) => { if (e.target.files) agregarArchivos(e.target.files); e.target.value = ''; }} />
        </div>
        {problema && <div className="mt-1 text-[10.5px] text-amber-200" role="alert">{problema}</div>}
        {archivos.length > 0 && (
          <div className="mt-1.5 grid max-h-[96px] grid-cols-1 gap-1 overflow-y-auto pr-0.5">
            {archivos.map((a) => (
              <FichaAdjunto key={a.id} ficha={a} icono="archivo" onQuitar={() => setArchivos((xs) => xs.filter((x) => x.id !== a.id))} />
            ))}
          </div>
        )}

        <div className={cn('mt-2 flex items-center justify-between gap-2', movil && 'mt-4 flex-col items-stretch gap-3')}>
          <label className={cn('flex cursor-pointer items-center gap-1.5 text-[10.5px] text-neutral-300', movil && 'min-h-11 gap-3 text-[14px]')}>
            <Checkbox checked={revisar} onCheckedChange={(v) => setRevisar(v === true)} />
            Revisar brief antes de enviar
          </label>
          <Button size="sm" className={cn('h-7 bg-white text-[11.5px] font-semibold text-neutral-900 hover:bg-white/90', movil && 'h-12 text-[15px]')} disabled={!texto.trim() || faltaRepo || !!problema || enviando || !!faseDe('peticiones') || sinServidor}
            title={faseDe('peticiones') ? `Las peticiones a Juan se conectan en la fase ${faseDe('peticiones')}` : sinServidor ? SIN_SERVIDOR : faltaRepo ? avisoRepo : problema ?? undefined} onClick={() => void enviar()}>
            <Send /> {enviando ? (archivos.length ? 'Subiendo…' : 'Enviando…') : 'Enviar a la oficina'}
          </Button>
        </div>
      </div>

      {error && <div className={cn('px-3 pb-2 text-[11px] text-red-300', movil && 'px-0 pt-2 text-[13.5px]')} role="alert">{error}</div>}

      {arrastrando && (
        <div className="pointer-events-none absolute inset-1 grid place-items-center rounded-xl border-2 border-dashed border-white/40 bg-neutral-900/85 text-[12px] font-semibold text-neutral-100">
          <span className="flex items-center gap-1.5"><Upload className="size-4" /> Suelta archivos o el ZIP del proyecto</span>
        </div>
      )}
    </Marco>
  );
}
