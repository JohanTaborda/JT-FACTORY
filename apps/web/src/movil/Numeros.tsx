// Números en el celular: el consumo de la semana, las corridas, lo que gasta cada carril, las
// entregas y la bandeja. Todo sale de los datos reales que ya trae la oficina; nada se inventa.
// Gráficas en SVG propio, de un solo color (el azul de la oficina); el uso del plan lleva su
// color de estado con etiqueta.
import { useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, OctagonAlert } from 'lucide-react';
import { lunesDe, type UsoIA } from '@jt/shared';
import { cn } from '@/lib/utils';
import { carrilPorId } from '@/carriles';
import { DEMOSTRACION } from '@/net/modo';
import { ordenarDecisiones, useMundo } from '@/store/mundo';
import { miles, USOS } from '@/ui/DetalleContador';
import { Vacio } from './AppMovil';
import { corridasDeLaSemana, nivelUso, tokensPorCarril } from './calculosNumeros';

const AZUL = '#3D8BE0';
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl bg-white/5 p-4 ring-1 ring-white/10">
      <h2 className="text-[13px] font-semibold tracking-wide text-neutral-400 uppercase">{titulo}</h2>
      {nota && <p className="mt-0.5 text-[12.5px] text-neutral-500">{nota}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const NIVELES = {
  bien: { texto: 'Dentro del tope', clase: 'text-[#0aac23]', barra: 'bg-[#0aac23]', Icono: CircleCheck },
  aviso: { texto: 'Cerca del tope', clase: 'text-[#fbb315]', barra: 'bg-[#fbb315]', Icono: CircleAlert },
  tope: { texto: 'Tope alcanzado: carriles en pausa', clase: 'text-[#dc3c3d]', barra: 'bg-[#dc3c3d]', Icono: OctagonAlert },
} as const;

/** Columnas verticales con su base; un toque elige una y muestra su valor arriba. */
function Columnas({ datos, inicial, unidad }: { datos: { etiqueta: string; nombre: string; valor: number }[]; inicial: number; unidad: (n: number) => string }) {
  const [sel, setSel] = useState(inicial);
  const max = Math.max(1, ...datos.map((d) => d.valor));
  const alto = 120;
  const ancho = 100 / datos.length;
  const elegido = datos[sel] ?? datos[0];
  return (
    <div>
      <p className="mb-2 text-[14px] text-neutral-300">
        <span className="font-semibold text-neutral-100">{elegido.nombre}:</span> <span className="tabular-nums">{unidad(elegido.valor)}</span>
      </p>
      <svg viewBox={`0 0 100 ${alto + 16}`} preserveAspectRatio="none" className="h-[150px] w-full" role="img"
        aria-label={datos.map((d) => `${d.nombre}: ${unidad(d.valor)}`).join('. ')}>
        <line x1="0" x2="100" y1={alto} y2={alto} stroke="rgba(255,255,255,0.15)" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
        {datos.map((d, i) => {
          const h = d.valor > 0 ? Math.max(1.5, (d.valor / max) * (alto - 6)) : 0;
          const w = Math.min(ancho - 2, 9);
          const x = i * ancho + (ancho - w) / 2;
          return (
            <g key={i} onClick={() => setSel(i)} className="cursor-pointer">
              <rect x={i * ancho} y="0" width={ancho} height={alto + 16} fill="transparent" />
              {h > 0 && <path d={`M${x},${alto} V${alto - h + 1.5} Q${x},${alto - h} ${x + 1.5},${alto - h} H${x + w - 1.5} Q${x + w},${alto - h} ${x + w},${alto - h + 1.5} V${alto} Z`}
                fill={AZUL} opacity={i === sel ? 1 : 0.7} />}
            </g>
          );
        })}
      </svg>
      <div className="grid text-center text-[12px] text-neutral-400" style={{ gridTemplateColumns: `repeat(${datos.length}, 1fr)` }}>
        {datos.map((d, i) => <span key={i} className={cn(i === sel && 'font-semibold text-neutral-100')}>{d.etiqueta}</span>)}
      </div>
    </div>
  );
}

/** Filas con barra horizontal proporcional a la mayor; el número va siempre en texto. */
function Filas({ filas }: { filas: { nombre: string; valor: number; detalle?: string }[] }) {
  const max = Math.max(1, ...filas.map((f) => f.valor));
  return (
    <ul className="space-y-2.5">
      {filas.map((f) => (
        <li key={f.nombre}>
          <div className="flex items-baseline justify-between gap-2 text-[14px]">
            <span className="truncate font-medium text-neutral-100">{f.nombre}</span>
            <span className="shrink-0 text-neutral-300 tabular-nums">{f.detalle ?? `${miles(f.valor)} tokens`}</span>
          </div>
          <div className="mt-1 h-2.5 rounded-r bg-white/8">
            <div className="h-full rounded-r-[4px]" style={{ width: `${(f.valor / max) * 100}%`, background: AZUL }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Un número grande con su texto; sin valor (null) muestra "—", nunca un número inventado. */
function Cuadro({ valor, texto, alerta, unidad = '' }: { valor: number | null; texto: string; alerta?: boolean; unidad?: string }) {
  return (
    <div className="rounded-lg bg-white/5 px-3 py-2.5 ring-1 ring-white/8">
      <p className={cn('text-[24px] leading-none font-bold tabular-nums', alerta && (valor ?? 0) > 0 ? 'text-[#f18a59]' : 'text-neutral-100')}>{valor === null ? '—' : `${valor}${unidad}`}</p>
      <p className="mt-1 text-[12.5px] leading-tight text-neutral-400">{texto}</p>
    </div>
  );
}

export function Numeros() {
  const consumo = useMundo((s) => s.consumo);
  const alertas = useMundo((s) => s.alertas);
  const corridas = useMundo((s) => s.corridas);
  const ritmo = useMundo((s) => s.ritmo);
  const ciclo = useMundo((s) => s.metricas.tiempoCicloHoras);
  const verde = useMundo((s) => s.metricas.pruebasVerdePrimera);
  const personajes = useMundo((s) => s.personajes);
  const decisiones = useMundo((s) => s.decisiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const pendientes = ordenarDecisiones(decisiones, hallazgos);
  const urgentes = pendientes.filter((d) => 'prioridad' in d && d.prioridad === 'urgente').length;
  const semana = consumo?.semana ?? lunesDe(new Date().toISOString());
  const c = corridasDeLaSemana(corridas, semana);
  const carriles = tokensPorCarril(corridas);
  const hoy = (new Date().getDay() + 6) % 7;

  return (
    <div className="space-y-3">
      <Seccion titulo="Uso del plan" nota="Consumo propio de la fábrica desde el lunes. Claude no informa lo que queda del plan.">
        {consumo ? (() => {
          const n = NIVELES[nivelUso(consumo.porcentaje, alertas.usoPlanAviso, alertas.usoPlanPausa)];
          return (
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[34px] leading-none font-bold tabular-nums">{consumo.porcentaje.toLocaleString('es-CO')} %</span>
                <span className="text-right text-[13px] text-neutral-400 tabular-nums">{miles(consumo.usados)} de {miles(consumo.tope)} tokens</span>
              </div>
              <div className="relative mt-2 h-3 rounded-full bg-white/10">
                <div className={cn('h-full rounded-full', n.barra)} style={{ width: `${Math.min(100, consumo.porcentaje)}%` }} />
                <div className="absolute -inset-y-0.5 w-0.5 bg-neutral-300" style={{ left: `${alertas.usoPlanAviso}%` }} />
              </div>
              <p className={cn('mt-2 flex items-center gap-1.5 text-[13.5px] font-semibold', n.clase)}><n.Icono className="size-4" /> {n.texto}</p>
              <p className="mt-0.5 text-[12.5px] text-neutral-500">Aviso al {alertas.usoPlanAviso} % (la raya); al {alertas.usoPlanPausa} % se pausan los carriles hasta el lunes.</p>
            </div>
          );
        })() : <Vacio>{DEMOSTRACION ? 'La demostración no tiene consumo real.' : 'Esperando el consumo del servidor.'}</Vacio>}
      </Seccion>

      {consumo && (
        <Seccion titulo="Consumo por día" nota="Toca un día para ver sus tokens.">
          <Columnas datos={consumo.porDia.map((v, i) => ({ etiqueta: DIAS[i][0], nombre: DIAS[i], valor: v }))} inicial={hoy} unidad={(n) => `${miles(n)} tokens`} />
        </Seccion>
      )}

      <Seccion titulo="Corridas esta semana">
        <div className="grid grid-cols-3 gap-2">
          <Cuadro valor={c.enCurso} texto="en curso" />
          <Cuadro valor={c.enCola} texto="en cola" />
          <Cuadro valor={c.esperan} texto="te esperan" alerta />
          <Cuadro valor={c.terminadas} texto="terminadas" />
          <Cuadro valor={c.fallidas} texto="fallidas" alerta />
          <Cuadro valor={c.canceladas} texto="canceladas" />
        </div>
      </Seccion>

      <Seccion titulo="Ritmo de trabajo" nota="Corridas de los últimos 30 días. Sin corridas con PR o con suite, sale «—».">
        <div className="grid grid-cols-2 gap-2">
          <Cuadro valor={ciclo ?? null} unidad=" h" texto="tiempo de ciclo: del pedido al PR listo" />
          <Cuadro valor={verde ?? null} unidad=" %" texto="pruebas en verde: la suite pasa a la primera" />
        </div>
      </Seccion>

      <Seccion titulo="Lo que gasta cada carril" nota="Corridas terminadas que conoce la oficina; el promedio es por corrida.">
        {carriles.length ? (
          <Filas filas={carriles.map((x) => ({
            nombre: carrilPorId[x.carrilId]?.nombre ?? x.carrilId, valor: x.promedio,
            detalle: `${miles(x.promedio)} · ${x.corridas} ${x.corridas === 1 ? 'corrida' : 'corridas'}`,
          }))} />
        ) : <Vacio>Todavía no hay corridas terminadas.</Vacio>}
      </Seccion>

      {consumo && Object.keys(consumo.porUso).length > 0 && (
        <Seccion titulo="Consumo por uso" nota="Esta semana, de mayor a menor.">
          <Filas filas={(Object.entries(consumo.porUso) as [UsoIA, number][]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([u, v]) => ({ nombre: USOS[u], valor: v }))} />
        </Seccion>
      )}

      {consumo && Object.keys(consumo.porPersonaje).length > 0 && (
        <Seccion titulo="Consumo por personaje" nota="Esta semana, de mayor a menor.">
          <Filas filas={Object.entries(consumo.porPersonaje).sort((a, b) => b[1] - a[1]).slice(0, 6)
            .map(([id, v]) => ({ nombre: id === 'fabrica' ? 'La fábrica' : personajes[id]?.nombre ?? id, valor: v }))} />
        </Seccion>
      )}

      {ritmo.length > 0 && (
        <Seccion titulo="Entregas por semana" nota="PRs fusionados. Toca una semana.">
          <Columnas datos={ritmo.map((s) => ({ etiqueta: fechaCorta(s.inicio), nombre: `Semana del ${fechaCorta(s.inicio)}`, valor: s.fusionados }))}
            inicial={ritmo.length - 1} unidad={(n) => `${n} ${n === 1 ? 'PR fusionado' : 'PRs fusionados'}`} />
        </Seccion>
      )}

      <Seccion titulo="Bandeja">
        <div className="grid grid-cols-2 gap-2">
          <Cuadro valor={pendientes.length} texto="decisiones te esperan" />
          <Cuadro valor={urgentes} texto="urgentes" alerta />
        </div>
      </Seccion>
    </div>
  );
}
