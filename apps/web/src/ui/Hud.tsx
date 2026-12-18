// Barra superior: marca y estado del servidor (o la insignia Demostración), los 8 contadores y
// los botones de cámara. Un clic en un contador abre su detalle. Un contador cuya fuente todavía
// no está conectada muestra "—" y, al pasar el mouse, la fase en que se conecta.
import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Clapperboard, Eye, LogOut, RefreshCw, Scan, X, Music } from 'lucide-react';
import type { EstadoServidor } from '@jt/shared';
import { haceCuanto, hora } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { cerrarSesion, verificarClaude } from '@/net/api';
import { PISTAS, useMusica } from '@/musica';
import { cambiarDemostracion, DEMOSTRACION } from '@/net/modo';
import { useUi, type Contador as IdContador } from '@/store/ui';
import { Panel } from './Panel';
import { textoContadores } from './contadores';
import { fechaConAnio, fechaCorta } from './formato';
import { useNiveles, useReloj, type Nivel } from './reglas';

/** Colores de cada nivel: fondo, valor y textos pequeños. */
const COLOR: Record<'rojo' | 'ambar', [string, string, string]> = {
  rojo: ['bg-red-500/18 hover:bg-red-500/25', 'text-red-300', 'text-red-200/90'],
  ambar: ['bg-amber-500/15 hover:bg-amber-500/22', 'text-amber-300', 'text-amber-200/90'],
};

/**
 * Un contador lee su nivel con su propio id, así una regla no puede quedar en otro contador. Su valor
 * viene de textoContadores: «—» si su fuente se conecta en otra fase o si no hay datos del servidor.
 */
function Contador({ id, niveles, valor, extra, etiqueta, titulo, className }: {
  id: IdContador; niveles: Record<IdContador, Nivel>; valor: ReactNode; extra?: string; etiqueta: string; titulo?: string; className?: string;
}) {
  const fase = useMundo((s) => s.pendientes[id]);
  // El reloj es la hora del navegador: sigue aunque no haya servidor.
  const sinDatos = useMundo((s) => !s.cargado) && id !== 'fecha';
  if (sinDatos) titulo = `${titulo ?? etiqueta}. Sin conexión con el servidor: no hay datos.`;
  else if (fase) titulo = `${titulo ?? etiqueta}. Se conecta en la fase ${fase}.`;
  const gris = sinDatos || !!fase;
  const nivel = gris ? null : niveles[id];
  const [fondo, texto, chico] = nivel ? COLOR[nivel] : ['', 'text-white', 'text-neutral-400'];
  return (
    <button title={titulo} data-contador={id} data-nivel={nivel ?? ''} onClick={() => useUi.getState().abrirDetalle(id)}
      className={cn('pointer-events-auto flex min-w-[64px] flex-auto flex-col justify-center border-r border-white/8 px-2 py-1.5 text-left transition-colors last:border-r-0 hover:bg-white/8 2xl:min-w-[78px] 2xl:px-3',
        fondo, className)}>
      <span className={cn('flex items-baseline gap-1 text-[14px] leading-tight font-bold whitespace-nowrap tabular-nums 2xl:text-[17px]', gris ? 'text-neutral-500' : texto)}>
        {valor}
        {extra && <span className={cn('truncate text-[10px] font-semibold 2xl:text-[11px]', chico)}>{extra}</span>}
      </span>
      <span className={cn('truncate text-[10px] leading-tight', chico)}>{etiqueta}</span>
    </button>
  );
}

/** En modo Demostración, en lugar del estado del servidor: el guion de la Etapa A con datos de ejemplo. */
function InsigniaDemostracion() {
  return (
    <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[9.5px] font-semibold text-amber-300 ring-1 ring-amber-300/50"
      title="Guion y datos de ejemplo de la Etapa A; no usa el servidor">
      <Clapperboard className="size-3" /> Demostración
    </span>
  );
}

const BOTON_MARCA = 'grid size-6 shrink-0 place-items-center rounded-md text-neutral-400 hover:bg-white/10 hover:text-white';

const INSIGNIA = {
  bien: ['bg-emerald-500/15 text-emerald-300 ring-emerald-400/40', 'bg-emerald-400'],
  aviso: ['bg-amber-500/15 text-amber-300 ring-amber-400/40', 'bg-amber-400'],
  mal: ['bg-red-500/15 text-red-300 ring-red-400/40', 'bg-red-400'],
} as const;

const vence = (f?: string) => (f ? `vence el ${fechaConAnio(f)}` : undefined);
export const GITHUB: Record<EstadoServidor['github'], string> = {
  revisando: 'Revisando…', ok: 'Funciona', sin_token: 'Sin token', invalido: 'Rechaza el token', sin_acceso: 'Sin acceso',
};
export const CLAUDE: Record<NonNullable<EstadoServidor['claude']>, string> = {
  revisando: 'Sin verificar', ok: 'Funciona', sin_token: 'Sin token', invalido: 'Rechaza el token', api_key: 'Desactivado (ANTHROPIC_API_KEY)',
};

/** El estado de una conexión dentro del detalle de la insignia. */
function Conexion({ nombre, estado, mal, motivo, extra }: { nombre: string; estado: string; mal: boolean; motivo?: string; extra?: string }) {
  return (
    <div className="rounded-lg bg-white/5 px-2.5 py-1.5 ring-1 ring-white/8">
      <div className="flex items-start justify-between gap-3">
        <span className="shrink-0 font-semibold">{nombre}</span>
        <span className={cn('text-right text-[11px] font-semibold', mal ? 'text-red-300' : 'text-neutral-300')}>{estado}</span>
      </div>
      {motivo && <p className="mt-0.5 text-[11px] leading-snug text-neutral-400">{motivo}</p>}
      {extra && <p className="mt-0.5 text-[10.5px] text-neutral-500">{extra}</p>}
    </div>
  );
}

/**
 * Insignia con el estado del servidor: En línea, Sin conexión, GitHub sin acceso o Claude sin
 * acceso (un token que no sirve), en lugar de fallar en silencio. Un clic abre el detalle de cada
 * conexión y el botón "Verificar conexión" con Claude. El detalle va en un portal, fijo debajo de
 * la insignia, para quedar siempre por encima de la barra superior y de los demás paneles.
 */
export function EstadoServidorInsignia({ grande }: { grande?: boolean } = {}) {
  const conexion = useMundo((s) => s.conexion);
  const servidor = useMundo((s) => s.servidor);
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const alternar = () => {
    const r = boton.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 308)) });
    setAbierto(!abierto);
  };
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const githubMal = servidor.github === 'invalido' || servidor.github === 'sin_acceso';
  const claudeMal = servidor.claude === 'invalido' || servidor.claude === 'api_key';
  const [tono, texto] =
    conexion !== 'en_linea' ? ['mal', 'Sin conexión'] as const
      : githubMal && claudeMal ? ['mal', 'GitHub y Claude sin acceso'] as const
      : githubMal ? ['mal', 'GitHub sin acceso'] as const
      : claudeMal ? ['mal', 'Claude sin acceso'] as const
      : servidor.github === 'sin_token' || servidor.claude === 'sin_token' ? ['aviso', 'En línea · falta un token'] as const
      : ['bien', 'En línea'] as const;
  const [clase, punto] = INSIGNIA[tono];
  const verificar = async () => {
    setVerificando(true);
    setError(await verificarClaude());
    setVerificando(false);
  };
  return (
    <div className="relative ml-auto">
      <button ref={boton} onClick={alternar} data-servidor={servidor.github} data-claude={servidor.claude ?? ''} title="Ver el estado de las conexiones"
        className={cn('inline-flex items-center gap-1 rounded-full font-semibold whitespace-nowrap ring-1', grande ? 'px-2.5 py-1 text-[12px]' : 'px-2 py-0.5 text-[9.5px]', clase)}>
        <span className={cn('size-1.5 rounded-full', punto, tono === 'bien' && 'animate-pulse')} />
        {texto}
      </button>
      {abierto && createPortal(
        <div className="dark fixed z-[80] w-[300px] space-y-1.5 rounded-xl bg-neutral-900/95 p-2.5 font-sans text-[12px] text-neutral-100 shadow-2xl ring-1 ring-white/10 backdrop-blur-md"
          style={{ top: pos.top, left: pos.left }}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Conexiones</span>
            <button className="text-neutral-400 hover:text-white" onClick={() => setAbierto(false)} aria-label="Cerrar"><X className="size-3.5" /></button>
          </div>
          <Conexion nombre="Servidor" estado={conexion === 'en_linea' ? 'En línea' : 'Sin conexión'} mal={conexion !== 'en_linea'}
            motivo={conexion === 'en_linea' ? undefined : 'El navegador no llega al servidor; reintenta cada pocos segundos.'} />
          <Conexion nombre="GitHub" estado={GITHUB[servidor.github]} mal={githubMal} motivo={servidor.motivo}
            extra={servidor.tokenGithubVence ? `El token ${vence(servidor.tokenGithubVence)}.` : undefined} />
          <Conexion nombre="Claude (tu plan)" estado={servidor.claude ? CLAUDE[servidor.claude] : 'Sin dato'} mal={claudeMal} motivo={servidor.motivoClaude}
            extra={[servidor.tokenClaudeVence && `El token ${vence(servidor.tokenClaudeVence)}`, servidor.claudeVerificado && `verificado ${haceCuanto(servidor.claudeVerificado)}`]
              .filter(Boolean).join(' · ') || undefined} />
          <Button size="sm" className="h-7 w-full bg-white text-[11.5px] font-semibold text-neutral-900 hover:bg-white/90"
            disabled={verificando || conexion !== 'en_linea' || servidor.claude === 'api_key' || servidor.claude === 'sin_token'} onClick={() => void verificar()}>
            <RefreshCw className={cn(verificando && 'animate-spin')} /> {verificando ? 'Verificando…' : 'Verificar conexión con Claude'}
          </Button>
          <p className="text-[10.5px] leading-snug text-neutral-500">Hace una llamada mínima con Haiku; cuenta en el uso del plan.</p>
          {error && <p className="text-[11px] text-amber-300">{error}</p>}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Música tranquila: se prende y se apaga aquí; resaltado mientras suena. */
function BotonMusicaPc() {
  const sonando = useMusica((s) => s.sonando);
  const prendida = useMusica((s) => s.prendida);
  const pista = useMusica((s) => s.pista);
  const titulo = sonando && pista !== null ? `Música tranquila: ${PISTAS[pista].titulo}. Toca para apagarla.`
    : prendida ? 'Música tranquila: toca para reanudarla' : 'Música tranquila: toca para prenderla';
  return (
    <Button size="sm" variant="secondary" data-musica aria-pressed={sonando} aria-label={titulo} title={titulo}
      className={cn('h-9 w-9 px-0 ring-1 backdrop-blur-md', sonando ? 'bg-white text-neutral-900 ring-white hover:bg-white/90' : 'bg-neutral-900/82 text-neutral-100 ring-white/10 hover:bg-neutral-800')}
      onClick={() => useMusica.getState().alternar()}>
      <Music />
    </Button>
  );
}

export function Hud() {
  const cargado = useMundo((s) => s.cargado);
  const metricas = useMundo((s) => s.metricas);
  const pendientes = useMundo((s) => s.pendientes);
  const t = textoContadores({ cargado, metricas, pendientes });
  const niveles = useNiveles();
  const fecha = useReloj();
  const contemplar = useUi((s) => s.contemplar);
  const { enfocar, setContemplar, cerrar } = useUi.getState();

  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-stretch gap-2.5">
      <Panel className="w-[256px] shrink-0 justify-center px-3 py-2 2xl:w-[300px] 2xl:px-3.5">
        <div className="flex items-center gap-1.5">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-[#E0B43C] text-[11px] font-black text-neutral-900">JT</span>
          <span className="text-[17px] font-bold tracking-tight">Factory</span>
          {DEMOSTRACION ? (
            <>
              <InsigniaDemostracion />
              <button className={BOTON_MARCA} title="Salir de la demostración" onClick={() => cambiarDemostracion(false)}><X className="size-3.5" /></button>
            </>
          ) : (
            <>
              <EstadoServidorInsignia />
              <button className={BOTON_MARCA} title="Ver la demostración (guion de la Etapa A)" onClick={() => cambiarDemostracion(true)}><Clapperboard className="size-3.5" /></button>
              <button className={BOTON_MARCA} title="Cerrar sesión" onClick={() => void cerrarSesion()}><LogOut className="size-3.5" /></button>
            </>
          )}
        </div>
        <p className="mt-0.5 hidden text-[10.5px] leading-snug text-neutral-400 2xl:block">
          {DEMOSTRACION ? 'Demostración · el guion de la Etapa A con datos de ejemplo' : 'Oficina en vivo · el trabajo real de la fábrica'}
        </p>
      </Panel>

      <Panel className="min-w-0 flex-1 flex-row items-stretch overflow-hidden">
        <Contador id="fecha" niveles={niveles} valor={hora(fecha)} etiqueta={fechaCorta(fecha)} titulo="Hora real del servidor (Bogotá)" />
        <Contador id="curso" niveles={niveles} {...t.curso} etiqueta="En curso"
          titulo="Corridas trabajando ahora y cuántas esperan en cola" />
        <Contador id="prs" niveles={niveles} {...t.prs} etiqueta="PRs por revisar"
          titulo="Pull requests listos que esperan que los fusiones (días del más antiguo)" />
        <Contador id="entregado" niveles={niveles} {...t.entregado} etiqueta="Entregado (semana)" titulo="PRs fusionados desde el lunes" />
        <Contador id="errores" niveles={niveles} {...t.errores} etiqueta="Errores en producción"
          titulo="Issues de Sentry abiertos sobre el umbral y usuarios afectados en 24 horas" />
        <Contador id="hallazgos" niveles={niveles} {...t.hallazgos} etiqueta="Hallazgos abiertos"
          titulo="Hallazgos de Auditoría sin resolver (críticos destacados)" />
        <Contador id="uso" niveles={niveles} {...t.uso} etiqueta="Uso del plan" titulo="Consumo propio de la fábrica en la semana frente a su tope (no lo que queda del plan)" />
        <Contador id="esperan" niveles={niveles} {...t.esperan} etiqueta="Esperan a Johan" className="min-w-[84px] 2xl:min-w-[96px]"
          titulo="Decisiones pendientes: ámbar si hay alguna; rojo si alguna es urgente o lleva más de 24 h" />
      </Panel>

      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
        <Button size="sm" variant="secondary" className="h-9 bg-neutral-900/82 text-neutral-100 ring-1 ring-white/10 backdrop-blur-md hover:bg-neutral-800"
          onClick={() => { cerrar(); enfocar({ tipo: 'general' }); }}>
          <Scan /> Vista general
        </Button>
        <Button size="sm" variant="secondary"
          className={cn('h-9 ring-1 backdrop-blur-md', contemplar ? 'bg-white text-neutral-900 ring-white hover:bg-white/90' : 'bg-neutral-900/82 text-neutral-100 ring-white/10 hover:bg-neutral-800')}
          onClick={() => setContemplar(!contemplar)}>
          <Eye /> Contemplar
        </Button>
        <BotonMusicaPc />
      </div>
    </div>
  );
}
