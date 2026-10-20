// Barra superior: marca y estado del servidor, los 8 contadores con datos reales (en la
// Etapa A, de ejemplo) y los botones de cámara. Un clic en un contador abre su detalle.
import type { ReactNode } from 'react';
import { Eye, Scan } from 'lucide-react';
import { hora } from '@jt/shared';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useMundo } from '@/store/mundo';
import { useUi, type Contador as IdContador } from '@/store/ui';
import { Panel } from './Panel';
import { fechaCorta } from './formato';
import { useNiveles, useReloj, type Nivel } from './reglas';

/** Colores de cada nivel: fondo, valor y textos pequeños. */
const COLOR: Record<'rojo' | 'ambar', [string, string, string]> = {
  rojo: ['bg-red-500/18 hover:bg-red-500/25', 'text-red-300', 'text-red-200/90'],
  ambar: ['bg-amber-500/15 hover:bg-amber-500/22', 'text-amber-300', 'text-amber-200/90'],
};

/** Un contador lee su nivel con su propio id, así una regla no puede quedar en otro contador. */
function Contador({ id, niveles, valor, extra, etiqueta, titulo, className }: {
  id: IdContador; niveles: Record<IdContador, Nivel>; valor: ReactNode; extra?: string; etiqueta: string; titulo?: string; className?: string;
}) {
  const nivel = niveles[id];
  const [fondo, texto, chico] = nivel ? COLOR[nivel] : ['', 'text-white', 'text-neutral-400'];
  return (
    <button title={titulo} data-contador={id} data-nivel={nivel ?? ''} onClick={() => useUi.getState().abrirDetalle(id)}
      className={cn('pointer-events-auto flex min-w-[64px] flex-auto flex-col justify-center border-r border-white/8 px-2 py-1.5 text-left transition-colors last:border-r-0 hover:bg-white/8 2xl:min-w-[78px] 2xl:px-3',
        fondo, className)}>
      <span className={cn('flex items-baseline gap-1 text-[14px] leading-tight font-bold whitespace-nowrap tabular-nums 2xl:text-[17px]', texto)}>
        {valor}
        {extra && <span className={cn('truncate text-[10px] font-semibold 2xl:text-[11px]', chico)}>{extra}</span>}
      </span>
      <span className={cn('truncate text-[10px] leading-tight', chico)}>{etiqueta}</span>
    </button>
  );
}

/** Insignia con el estado del servidor: En línea o Sin conexión. */
function EstadoServidor() {
  const conexion = useMundo((s) => s.conexion);
  const enLinea = conexion === 'en_linea';
  return (
    <span className={cn('ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ring-1',
      enLinea ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/40' : 'bg-red-500/15 text-red-300 ring-red-400/40')}>
      <span className={cn('size-1.5 rounded-full', enLinea ? 'animate-pulse bg-emerald-400' : 'bg-red-400')} />
      {enLinea ? 'En línea' : 'Sin conexión'}
    </span>
  );
}

export function Hud() {
  const m = useMundo((s) => s.metricas);
  const niveles = useNiveles();
  const fecha = useReloj();
  const contemplar = useUi((s) => s.contemplar);
  const { enfocar, setContemplar, cerrar } = useUi.getState();

  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex items-stretch gap-2.5">
      <Panel className="w-[236px] shrink-0 justify-center px-3 py-2 2xl:w-[296px] 2xl:px-3.5">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-md bg-[#E0B43C] text-[11px] font-black text-neutral-900">JT</span>
          <span className="text-[17px] font-bold tracking-tight">Factory</span>
          <EstadoServidor />
        </div>
        <p className="mt-0.5 hidden text-[10.5px] leading-snug text-neutral-400 2xl:block">Oficina en vivo · el trabajo real de la fábrica, con datos de ejemplo</p>
      </Panel>

      <Panel className="min-w-0 flex-1 flex-row items-stretch overflow-hidden">
        <Contador id="fecha" niveles={niveles} valor={hora(fecha)} etiqueta={fechaCorta(fecha)} titulo="Hora real del servidor (Bogotá)" />
        <Contador id="curso" niveles={niveles} valor={m.corridasEnCurso} extra={`· ${m.corridasEnCola} en cola`} etiqueta="En curso"
          titulo="Corridas trabajando ahora y cuántas esperan en cola" />
        <Contador id="prs" niveles={niveles} valor={m.prsPorRevisar} extra={m.prsPorRevisar ? `· ${m.prMasAntiguoDias} d` : undefined} etiqueta="PRs por revisar"
          titulo="Pull requests listos que esperan que los fusiones (días del más antiguo)" />
        <Contador id="entregado" niveles={niveles} valor={m.entregadoSemana} etiqueta="Entregado (semana)" titulo="PRs fusionados desde el lunes" />
        <Contador id="errores" niveles={niveles} valor={m.erroresProduccion} extra={`· ${m.usuariosAfectados24h} usuarios`} etiqueta="Errores en producción"
          titulo="Issues de Sentry abiertos sobre el umbral y usuarios afectados en 24 horas" />
        <Contador id="hallazgos" niveles={niveles} valor={m.hallazgosAbiertos} extra={m.hallazgosCriticos ? `· ${m.hallazgosCriticos} crít.` : undefined} etiqueta="Hallazgos abiertos"
          titulo="Hallazgos de Auditoría sin resolver (críticos destacados)" />
        <Contador id="uso" niveles={niveles} valor={`${m.usoPlanSemana}%`} etiqueta="Uso del plan" titulo="Consumo de la semana frente al tope del plan" />
        <Contador id="esperan" niveles={niveles} valor={m.esperanAJohan} etiqueta="Esperan a Johan" className="min-w-[84px] 2xl:min-w-[96px]"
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
      </div>
    </div>
  );
}
