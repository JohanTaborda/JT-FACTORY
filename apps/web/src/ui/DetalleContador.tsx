// Detalle de un contador de la barra superior (en la Etapa B sale de GET /api/metricas).
// Cada uno muestra su lista: corridas, PRs con su enlace a GitHub, issues de Sentry,
// hallazgos, uso del plan por carril o las decisiones que esperan a Johan.
import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import type { ConsumoPlan, UsoIA } from '@jt/shared';
import { haceCuanto, hora, horasDesde, lunesDe, ahora } from '@jt/shared';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { carriles, carrilPorId, nombrePaso, numeroCorrida, pasoDe } from '@/carriles';
import { ordenarDecisiones, useMundo } from '@/store/mundo';
import { useUi, type Contador } from '@/store/ui';
import { EtiquetaArea } from './DecisionCards';
import { CI, ESTADO_CORRIDA, ESTADO_PR, TIPO_DECISION, fechaCorta } from './formato';
import { useNiveles, useReloj } from './reglas';
import { DEMOSTRACION } from '@/net/modo';

const TITULO: Record<Contador, { titulo: string; descripcion: string }> = {
  fecha: { titulo: 'Fecha y hora', descripcion: 'La hora real del servidor, en Bogotá. No hay velocidades ni pausa: la oficina avanza al ritmo del trabajo.' },
  curso: { titulo: 'En curso', descripcion: 'Corridas trabajando ahora y las que esperan turno. Nunca corren más de 2 a la vez. Se pone en rojo si alguna lleva más de un día en cola.' },
  prs: { titulo: 'PRs por revisar', descripcion: 'Pull requests listos que esperan que los fusiones en GitHub. Se pone en rojo si alguno lleva más de 2 días esperando.' },
  entregado: { titulo: 'Entregado (semana)', descripcion: 'PRs fusionados desde el lunes. Nunca se pone en rojo: es tu ritmo.' },
  errores: { titulo: 'Errores en producción', descripcion: 'Issues de Sentry abiertos y usuarios afectados en las últimas 24 horas. Se pone en rojo si alguno supera el umbral.' },
  hallazgos: { titulo: 'Hallazgos abiertos', descripcion: 'Hallazgos de Auditoría y de Sentry sin resolver. Se pone en rojo si hay alguno crítico.' },
  uso: { titulo: 'Uso del plan', descripcion: 'Consumo propio de la fábrica en la semana frente a su tope. Aviso al pasar del 80 %; al 100 % se pausan los carriles y el chat sigue funcionando.' },
  esperan: { titulo: 'Esperan a Johan', descripcion: 'Decisiones pendientes en tu bandeja, en el orden de Juan. Ninguna se resuelve sola. Ámbar si hay alguna; rojo si alguna es urgente o lleva más de 24 horas.' },
};

const Fila = ({ children, alerta }: { children: ReactNode; alerta?: boolean }) => (
  <div className={cn('rounded-lg bg-white/5 p-2.5 ring-1', alerta ? 'ring-red-500/60' : 'ring-white/8')}>{children}</div>
);
const Chip = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('shrink-0 rounded px-1.5 py-px text-[10px] font-bold', className)}>{children}</span>
);
const Vacio = ({ texto }: { texto: string }) => <p className="text-[12.5px] text-neutral-500">{texto}</p>;
const Enlace = ({ url, texto }: { url: string; texto: string }) => (
  <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-sky-300 hover:text-sky-200">
    {texto} <ExternalLink className="size-3" />
  </a>
);

function Corridas() {
  const corridas = useMundo((s) => s.corridas);
  const peticiones = useMundo((s) => s.peticiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const personajes = useMundo((s) => s.personajes);
  const colaMax = useMundo((s) => s.alertas.colaMaxHoras);
  const lista = corridas.filter((c) => c.estado === 'en_curso' || c.estado === 'en_cola')
    .sort((a, b) => (a.estado === b.estado ? a.inicio.localeCompare(b.inicio) : a.estado === 'en_curso' ? -1 : 1));
  if (!lista.length) return <Vacio texto="No hay corridas en curso ni en cola." />;
  return (
    <div className="space-y-1.5">
      {lista.map((c) => {
        const paso = pasoDe(c, peticiones);
        const titulo = peticiones.find((p) => p.id === c.peticionId)?.texto ?? hallazgos.find((h) => h.id === c.hallazgoId)?.titulo ?? '';
        const enColaMucho = c.estado === 'en_cola' && horasDesde(c.inicio) > colaMax;
        return (
          <Fila key={c.id} alerta={enColaMucho}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">{numeroCorrida(c.id)} · {titulo}</span>
              <Chip className={ESTADO_CORRIDA[c.estado].clase}>{ESTADO_CORRIDA[c.estado].texto}</Chip>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-neutral-400">
              <span>{carrilPorId[c.carrilId].nombre}</span>
              {paso && <span>· {nombrePaso(paso.id)} ({personajes[paso.agenteId]?.nombre ?? paso.agenteId})</span>}
              {c.repo && <span className="font-mono">· {c.repo}</span>}
              <span className={cn(enColaMucho && 'font-semibold text-red-300')}>· {c.estado === 'en_cola' ? 'en cola' : 'empezó'} {haceCuanto(c.inicio)}</span>
            </div>
          </Fila>
        );
      })}
    </div>
  );
}

/** Tiempo de ciclo y pruebas en verde de los últimos 30 días; "—" sin corridas que los midan. */
function RitmoTrabajo() {
  const ciclo = useMundo((s) => s.metricas.tiempoCicloHoras);
  const verde = useMundo((s) => s.metricas.pruebasVerdePrimera);
  const dato = (titulo: string, valor: string, nota: string) => (
    <div className="rounded-lg bg-white/5 px-3 py-2 ring-1 ring-white/8">
      <p className="text-[11px] text-neutral-400">{titulo}</p>
      <p className="text-[18px] leading-tight font-bold tabular-nums">{valor}</p>
      <p className="text-[10.5px] leading-tight text-neutral-500">{nota}</p>
    </div>
  );
  return (
    <div className="mb-3 grid grid-cols-2 gap-2">
      {dato('Tiempo de ciclo', ciclo === undefined ? '—' : `${ciclo} h`, 'Del pedido al PR listo, últimos 30 días.')}
      {dato('Pruebas en verde', verde === undefined ? '—' : `${verde} %`, 'Corridas cuya suite pasa a la primera, 30 días.')}
    </div>
  );
}

function Prs({ fusionados }: { fusionados?: boolean }) {
  const prs = useMundo((s) => s.prs);
  const maxDias = useMundo((s) => s.alertas.prMaxDias);
  const ritmo = useMundo((s) => s.ritmo);
  const lunes = lunesDe(ahora());
  const lista = fusionados
    ? prs.filter((p) => p.estado === 'fusionado' && (p.fusionado ?? '') >= lunes).sort((a, b) => (b.fusionado ?? '').localeCompare(a.fusionado ?? ''))
    : prs.filter((p) => p.estado === 'abierto' || p.estado === 'cambios').sort((a, b) => a.abierto.localeCompare(b.abierto));
  return (
    <div className="space-y-1.5">
      {!lista.length && <Vacio texto={fusionados ? 'Todavía no hay PRs fusionados esta semana.' : 'No hay PRs esperando revisión.'} />}
      {lista.map((p) => {
        const viejo = !fusionados && p.estado === 'abierto' && horasDesde(p.abierto) / 24 > maxDias;
        return (
          <Fila key={p.repo + p.numero} alerta={viejo}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold">#{p.numero} · {p.titulo}</span>
              <Chip className={fusionados ? 'bg-violet-500/80 text-white' : CI[p.ci].clase}>{fusionados ? ESTADO_PR.fusionado : p.estado === 'cambios' ? ESTADO_PR.cambios : CI[p.ci].texto}</Chip>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400">
              <span>
                <span className="font-mono">{p.repo}</span>
                {p.corridaId && <> · corrida {numeroCorrida(p.corridaId)}</>}
                {' · '}
                <span className={cn(viejo && 'font-semibold text-red-300')}>{fusionados ? `fusionado ${haceCuanto(p.fusionado!)}` : `abierto ${haceCuanto(p.abierto)}`}</span>
              </span>
              <Enlace url={p.url} texto="Abrir en GitHub" />
            </div>
          </Fila>
        );
      })}
      {fusionados && ritmo.length > 0 && (
        <div className="pt-2">
          <h4 className="mb-1 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Semanas anteriores</h4>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
            {ritmo.map((r) => (
              <div key={r.inicio} className="rounded bg-white/5 px-1 py-1.5">
                <div className="text-[14px] font-bold tabular-nums">{r.fusionados}</div>
                <div className="text-[9.5px] text-neutral-500">{fechaCorta(r.inicio)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Errores() {
  const issues = useMundo((s) => s.issues).filter((i) => i.estado === 'abierto');
  const umbral = useMundo((s) => s.alertas.sentryUmbralUsuarios);
  return (
    <div className="space-y-1.5">
      <p className="text-[11.5px] text-neutral-400">Umbral: un issue cuenta como error en producción si afecta a {umbral} usuarios o más en 24 horas.</p>
      {!issues.length && <Vacio texto="No hay issues abiertos en Sentry." />}
      {issues.map((i) => (
        <Fila key={i.id} alerta={i.sobreUmbral}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[12.5px] font-semibold">{i.titulo}</span>
            <Chip className={i.sobreUmbral ? 'bg-red-500/85 text-white' : 'bg-white/12 text-neutral-200'}>{i.sobreUmbral ? 'Sobre el umbral' : 'Bajo el umbral'}</Chip>
          </div>
          <div className="mt-1 text-[11px] text-neutral-400">
            <span className="font-mono">{i.id} · {i.repo}</span> · {i.usuarios24h} usuarios y {i.eventos24h} eventos en 24 h · último {haceCuanto(i.visto)}
          </div>
        </Fila>
      ))}
    </div>
  );
}

function Hallazgos() {
  const hallazgos = useMundo((s) => s.hallazgos).filter((h) => h.estado === 'nuevo' || h.estado === 'por_confirmar' || h.estado === 'aprobado');
  const ESTADO = { nuevo: 'Espera a Johan', por_confirmar: 'Martín lo confirma', aprobado: 'Corrección abierta', descartado: '', corregido: '' };
  if (!hallazgos.length) return <Vacio texto="No hay hallazgos abiertos." />;
  return (
    <div className="space-y-1.5">
      {hallazgos.map((h) => (
        <Fila key={h.id} alerta={h.severidad === 'critica'}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold">{h.titulo}</span>
            <Chip className={h.severidad === 'critica' ? 'bg-red-500 text-white' : 'bg-white/12 text-neutral-200'}>{h.severidad}</Chip>
          </div>
          <div className="mt-1 text-[11px] text-neutral-400">
            {h.origen === 'sentry' ? 'Sentry' : 'Revisión de código'} · <span className="font-mono">{h.repo}{h.archivo ? ` · ${h.archivo}${h.linea ? `:${h.linea}` : ''}` : ''}</span> · {ESTADO[h.estado]}
          </div>
        </Fila>
      ))}
    </div>
  );
}

export const USOS: Record<UsoIA, string> = {
  conversacion: 'Chat', junta: 'Juntas', opinion: 'Opinión formal', memoria: 'Memoria y resúmenes', bandeja: 'Textos de la bandeja', verificacion: 'Verificación de la conexión',
  brief: 'Brief de Juan', spec: 'Spec de Producto', implementacion: 'Implementación', escalado: 'Implementación (Opus)', revision: 'Revisión de código', suite: 'Suite de Calidad', pr: 'Apertura del PR', aporte: 'Aportes de las áreas',
  diseno: 'Diseño de Carolina', pruebas: 'Pruebas de aceptación', plan: 'Plan técnico de Asley', seguridad: 'Seguridad de Samuel', hallazgo: 'Error documentado por Martín', auditoria: 'Revisión de Auditoría', diagnostico: 'Diagnóstico de Calidad',
};
export const miles = (n: number) => (n >= 10_000 ? `${(n / 1000).toLocaleString('es-CO', { maximumFractionDigits: 0 })} mil` : n.toLocaleString('es-CO'));

/** Una fila con su barra proporcional al mayor de la lista. */
function FilaConsumo({ nombre, tokens, maximo }: { nombre: string; tokens: number; maximo: number }) {
  return (
    <div className="rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px] ring-1 ring-white/8">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">{nombre}</span>
        <span className="text-neutral-400 tabular-nums">{miles(tokens)} tokens</span>
      </div>
      <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-sky-400" style={{ width: `${maximo ? (tokens / maximo) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

/** Uso del plan con el servidor: el consumo de la fábrica por uso y por personaje. */
function UsoReal({ consumo }: { consumo: ConsumoPlan }) {
  const aviso = useMundo((s) => s.alertas.usoPlanAviso);
  const personajes = useMundo((s) => s.personajes);
  const porUso = (Object.entries(consumo.porUso) as [UsoIA, number][]).sort((a, b) => b[1] - a[1]);
  const porPersonaje = Object.entries(consumo.porPersonaje).sort((a, b) => b[1] - a[1]);
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-[28px] font-bold tabular-nums">{consumo.porcentaje.toLocaleString('es-CO')}%</span>
          <span className="text-[11px] text-neutral-400 tabular-nums">{miles(consumo.usados)} de {miles(consumo.tope)} tokens esta semana</span>
        </div>
        <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-white/10">
          <div className={cn('h-full rounded-full', consumo.porcentaje > aviso ? 'bg-red-400' : 'bg-emerald-400')} style={{ width: `${Math.min(100, consumo.porcentaje)}%` }} />
          <div className="absolute inset-y-0 w-0.5 bg-amber-300" style={{ left: `${aviso}%` }} title={`Aviso al ${aviso} %`} />
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-neutral-400">
          Es el consumo propio de la fábrica: los tokens que reporta cada llamada (entrada, salida y escritura de caché) desde el lunes,
          frente al tope de data/alertas.json. No es lo que te queda del plan: Claude no lo informa.
        </p>
        {consumo.carrilesEnPausa && (
          <p className="mt-1.5 rounded-md bg-red-500/15 px-2 py-1 text-[11.5px] font-semibold text-red-200 ring-1 ring-red-400/30">
            Llegó al tope: los carriles quedan en pausa hasta el lunes. El chat sigue funcionando.
          </p>
        )}
      </div>
      <div className="space-y-1">
        <h4 className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Por uso</h4>
        {porUso.map(([u, n]) => <FilaConsumo key={u} nombre={USOS[u]} tokens={n} maximo={porUso[0][1]} />)}
        {!porUso.length && <p className="text-[12px] text-neutral-500">Todavía no hay llamadas esta semana.</p>}
      </div>
      {porPersonaje.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Por personaje</h4>
          {porPersonaje.map(([id, n]) => <FilaConsumo key={id} nombre={id === 'fabrica' ? 'La fábrica (sin personaje)' : personajes[id]?.nombre ?? id} tokens={n} maximo={porPersonaje[0][1]} />)}
        </div>
      )}
      <p className="text-[11px] text-neutral-500 tabular-nums">
        Lecturas de caché: {miles(consumo.cacheLectura)} tokens (no cuentan para el tope).
      </p>
    </div>
  );
}

function Uso() {
  const consumo = useMundo((s) => s.consumo);
  if (consumo) return <UsoReal consumo={consumo} />;
  return <UsoEjemplo />;
}

/** En la Demostración: el consumo de ejemplo de las corridas, por carril. */
function UsoEjemplo() {
  const uso = useMundo((s) => s.metricas.usoPlanSemana);
  const aviso = useMundo((s) => s.alertas.usoPlanAviso);
  const corridas = useMundo((s) => s.corridas);
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-[28px] font-bold tabular-nums">{uso}%</span>
          <span className="text-[11px] text-neutral-400">del tope semanal</span>
        </div>
        <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-white/10">
          <div className={cn('h-full rounded-full', uso > aviso ? 'bg-red-400' : 'bg-emerald-400')} style={{ width: `${uso}%` }} />
          <div className="absolute inset-y-0 w-0.5 bg-amber-300" style={{ left: `${aviso}%` }} title={`Aviso al ${aviso} %`} />
        </div>
      </div>
      <div className="space-y-1">
        <h4 className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Por carril esta semana</h4>
        {carriles.map((c) => {
          const deCarril = corridas.filter((x) => x.carrilId === c.id && x.estado !== 'cancelada');
          const tokens = deCarril.reduce((t, x) => t + x.tokens, 0);
          return (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px] ring-1 ring-white/8">
              <span className="font-semibold">{c.nombre}</span>
              <span className="text-neutral-400 tabular-nums">
                {c.topeSemanal != null ? `${deCarril.length} de ${c.topeSemanal}` : deCarril.length} corridas · {(tokens / 1000).toLocaleString('es-CO', { maximumFractionDigits: 0 })} mil tokens
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Esperan() {
  const decisiones = useMundo((s) => s.decisiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const maxHoras = useMundo((s) => s.alertas.decisionMaxHoras);
  const lista = ordenarDecisiones(decisiones, hallazgos);
  if (!lista.length) return <Vacio texto="No hay nada pendiente." />;
  return (
    <div className="space-y-1.5">
      {lista.map((d) => (
        <Fila key={d.id} alerta={d.prioridad === 'urgente' || horasDesde(d.creada) > maxHoras}>
          <div className="flex items-center gap-1.5">
            <EtiquetaArea areaId={d.areaOrigenId} corta />
            <Chip className="bg-white/10 text-neutral-200">{TIPO_DECISION[d.tipo]}</Chip>
            <span className="ml-auto text-[10.5px] text-neutral-500">{haceCuanto(d.creada)}</span>
          </div>
          <div className="mt-1 text-[12.5px] font-semibold">{d.titulo}</div>
        </Fila>
      ))}
    </div>
  );
}

function Fecha() {
  const fecha = useReloj();
  const PROGRAMADO = [
    ['Cada hora', 'Revisión de Auditoría (Martín), si pasaron 7 días desde la última'],
    ['03:00', 'Respaldo nocturno de la base de datos'],
    ['Lunes 07:00', 'Resumen de costos de la fábrica (Emanuel)'],
  ];
  return (
    <div className="space-y-3">
      <div>
        <div className="text-[34px] font-bold tabular-nums">{hora(fecha)}</div>
        <div className="text-[12px] text-neutral-400">{fechaCorta(fecha)} · America/Bogota (UTC−5)</div>
      </div>
      <div className="space-y-1">
        <h4 className="text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">Trabajos programados</h4>
        {PROGRAMADO.map(([h, t]) => (
          <div key={h} className="flex gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px] ring-1 ring-white/8">
            <span className="w-[86px] shrink-0 font-mono text-neutral-400">{h}</span>
            <span>{t}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const CONTENIDO: Record<Contador, () => ReactNode> = {
  fecha: () => <Fecha />, curso: () => <Corridas />, prs: () => <Prs />, entregado: () => <><RitmoTrabajo /><Prs fusionados /></>,
  errores: () => <Errores />, hallazgos: () => <Hallazgos />, uso: () => <Uso />, esperan: () => <Esperan />,
};

/** Un contador sin fuente todavía: nunca un valor inventado. */
function SinFuente({ fase }: { fase: number }) {
  return (
    <p className="rounded-lg bg-white/5 px-3 py-3 text-[12.5px] text-neutral-300 ring-1 ring-white/8">
      Este contador se conecta en la fase {fase}. Mientras tanto muestra «—»: la oficina nunca muestra un valor inventado.
    </p>
  );
}

/** Sin conexión con el servidor: sus datos se borraron o todavía no llegan. */
function SinDatos() {
  return (
    <p className="rounded-lg bg-white/5 px-3 py-3 text-[12.5px] text-neutral-300 ring-1 ring-white/8">
      Sin conexión con el servidor: no hay datos. El contador muestra «—» hasta que vuelva la conexión.
    </p>
  );
}

export function DetalleContador() {
  const detalle = useUi((s) => s.detalle);
  const niveles = useNiveles();
  const pendientes = useMundo((s) => s.pendientes);
  const fase = detalle ? pendientes[detalle] : undefined;
  // Sin datos del servidor no hay detalle que mostrar (el reloj es la hora del navegador).
  const sinDatos = useMundo((s) => !s.cargado) && detalle !== 'fecha';
  return (
    <Dialog open={!!detalle} onOpenChange={(v) => !v && useUi.getState().abrirDetalle(null)}>
      <DialogContent
        className="dark max-w-[560px] border-white/10 bg-neutral-900/95 text-neutral-100 backdrop-blur-md sm:max-w-[560px]"
        onEscapeKeyDown={(e) => e.stopPropagation()}
      >
        {detalle && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-[17px]">
                {TITULO[detalle].titulo}
                {niveles[detalle] === 'rojo' && <Chip className="bg-red-500 text-white">En rojo</Chip>}
                {niveles[detalle] === 'ambar' && <Chip className="bg-amber-400 text-neutral-900">En ámbar</Chip>}
                {DEMOSTRACION && <Chip className="bg-white/10 font-semibold text-neutral-400">Datos de ejemplo</Chip>}
                {fase && <Chip className="bg-white/10 font-semibold text-neutral-400">Fase {fase}</Chip>}
              </DialogTitle>
              <DialogDescription className="text-neutral-400">{TITULO[detalle].descripcion}</DialogDescription>
            </DialogHeader>
            <div className="max-h-[60vh] overflow-y-auto pr-1">
              {sinDatos ? <SinDatos /> : fase ? <SinFuente fase={fase} /> : CONTENIDO[detalle]()}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
