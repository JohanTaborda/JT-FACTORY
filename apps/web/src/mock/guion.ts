// Guion de ejemplo de la Etapa A: recorre una corrida de Nueva función paso a paso, con los
// mismos mensajes que enviará el motor por WebSocket. No hay tareas simuladas: cada paso es un
// paso del carril (data/carriles.json) y quien lo termina lleva el trabajo a la bandeja del
// área siguiente y vuelve a su puesto.
//
// Recorrido: Juan lleva el brief a RevOps → Jimena valida la demanda → Tiffanni escribe la spec
// y Carolina diseña → la corrida espera tu aprobación de la spec → Brayan escribe las pruebas en
// rojo → Asley, Johnatan y Camila implementan y Asley revisa → Brayan corre la suite → Samuel
// revisa la seguridad → Luisa abre el PR → la corrida espera que lo fusiones. Las decisiones
// nunca se resuelven solas: el guion espera a que elijas. Al terminar empieza otra corrida.

import type { AccionDecision, AreaId, Corrida, Decision, EstadoPersonaje, MensajeMundo, PullRequest } from '@jt/shared';
import { ahora } from '@jt/shared';
import { useMundo } from '@/store/mundo';
import { carrilPorId, numeroCorrida, rutaBase } from '@/carriles';
import { ESPERAS } from './fabrica';

type Emitir = (m: MensajeMundo) => void;

/** Corridas que mueve el guion: las acciones de la bandeja no las tocan, el guion las sigue. */
export const corridasGuiadas = new Set<string>(['c-12']);

interface Etapa {
  pasoId: string;
  segundos: number;
  /** Quién trabaja en el paso y qué hace (incluye a los figurantes del área). */
  trabajan: [id: string, accion: string][];
  /** Quién lleva el trabajo al área del paso siguiente, si cambia de área. */
  lleva?: string;
}

const ETAPAS: Etapa[] = [
  { pasoId: 'nf-demanda', segundos: 14, trabajan: [['jimena', 'valida la demanda y el contexto']], lleva: 'jimena' },
  { pasoId: 'nf-spec', segundos: 16, trabajan: [['tiffanni', 'escribe la spec con criterios Dado / Cuando / Entonces'], ['product-owner', 'ordena los criterios de aceptación']] },
  { pasoId: 'nf-diseno', segundos: 14, trabajan: [['carolina', 'diseña las pantallas de la spec'], ['product-owner', 'revisa el diseño contra la spec']] },
  { pasoId: 'nf-aprob-spec', segundos: 0, trabajan: [], lleva: 'tiffanni' },
  { pasoId: 'nf-pruebas', segundos: 16, trabajan: [['brayan', 'convierte los criterios en pruebas (en rojo)'], ['tester-1', 'prepara los datos de prueba']], lleva: 'brayan' },
  { pasoId: 'nf-plan', segundos: 10, trabajan: [['asley', 'arma el plan técnico y reparte el trabajo']] },
  { pasoId: 'nf-backend', segundos: 14, trabajan: [['johnatan', 'escribe la prueba unitaria y el endpoint']] },
  { pasoId: 'nf-frontend', segundos: 14, trabajan: [['camila', 'escribe las pruebas de la pantalla y la implementa']] },
  { pasoId: 'nf-revision', segundos: 10, trabajan: [['asley', 'revisa el código de Johnatan y Camila']], lleva: 'asley' },
  { pasoId: 'nf-suite', segundos: 14, trabajan: [['brayan', 'corre toda la suite'], ['tester-1', 'hace la revisión exploratoria'], ['tester-2', 'corre las pruebas que ya existían']], lleva: 'brayan' },
  { pasoId: 'nf-seguridad', segundos: 12, trabajan: [['samuel', 'revisa la seguridad del cambio'], ['ing-infra', 'prepara el entorno del CI']] },
  { pasoId: 'nf-pr', segundos: 10, trabajan: [['luisa', 'abre el PR con el CI en verde'], ['ing-infra', 'vigila el CI del PR']] },
  { pasoId: 'nf-fusion', segundos: 0, trabajan: [] },
];

/** Funciones de las corridas que siguen a la #12, en orden. */
const SIGUIENTES = ['Favoritos en el catálogo', 'Notificaciones de envío', 'Cupones por cliente'];
const REPO = 'jtaborda/portal-clientes';

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera hasta que se cumpla una condición del estado (o hasta `maxMs`, si se da). */
function hasta(cond: () => boolean, maxMs = 0): Promise<void> {
  return new Promise((listo) => {
    if (cond()) return listo();
    let t: ReturnType<typeof setTimeout> | undefined;
    const fin = () => { deshacer(); if (t) clearTimeout(t); listo(); };
    const deshacer = useMundo.subscribe(() => { if (cond()) fin(); });
    if (maxMs) t = setTimeout(fin, maxMs);
  });
}

const s = () => useMundo.getState();
const areaCorta = (id: AreaId) => (s().areas.find((a) => a.id === id)?.nombre ?? id).replace(/ \(.*\)$/, '');
const ruta = rutaBase('nueva_funcion');
const indice = (pasoId: string) => ruta.findIndex((p) => p.id === pasoId);
const corridaDe = (id: string) => s().corridas.find((c) => c.id === id)!;

/** Estado y "ahora" de una persona: dos mensajes aparte, el estado solo lleva EstadoPersonaje. */
const ponerA = (id: string, estado: EstadoPersonaje, ahora: string | null, corridaId: string | null): MensajeMundo[] => [
  { tipo: 'personaje.estado', id, estado },
  { tipo: 'personaje.ahora', id, ahora, corridaId },
];

/**
 * Deja libre a una persona al terminar su parte. Si tiene otra decisión de Johan pendiente,
 * vuelve a esperarla (con su ícono de espera); si no, queda libre.
 */
export function descansar(id: string): MensajeMundo[] {
  const pendiente = Object.entries(ESPERAS).find(([d, e]) => e.persona === id && s().decisiones.some((x) => x.id === d && x.estado === 'pendiente'));
  if (pendiente) return ponerA(id, 'esperando', pendiente[1].ahora, pendiente[1].corridaId ?? null);
  return ponerA(id, 'inactivo', null, null);
}

/** Johan resolvió una decisión: quien la esperaba deja de esperar. */
export function liberarEspera(decisionId: string, emitir: Emitir) {
  const e = ESPERAS[decisionId];
  const p = e && s().personajes[e.persona];
  // Si va caminando con una entrega, se corrige también lo que tenía guardado para cuando vuelva.
  const esperaraAlVolver = p && s().diferido[e.persona]?.estado?.estado === 'esperando';
  if (p && (p.estado === 'esperando' || esperaraAlVolver)) descansar(e.persona).forEach(emitir);
}

export async function correrGuion(emitir: Emitir) {
  // Espera a que la escena monte las figuras: si alguien empieza a caminar antes de existir,
  // aparece ya en su destino y nunca avisa que llegó.
  await esperar(4000);
  let primera = true;
  let vuelta = 0;
  for (;;) {
    const n = primera ? 12 : Math.max(...s().corridas.map((c) => Number(c.id.slice(2)) || 0)) + 1;
    await correrCorrida(n, primera, SIGUIENTES[vuelta % SIGUIENTES.length], emitir);
    primera = false;
    vuelta++;
    await esperar(15_000);
    // Cada carril tiene un tope semanal: si ya se llegó, la siguiente corrida espera a la próxima semana.
    const { topeSemanal, nombre } = carrilPorId.nueva_funcion;
    const usadas = s().corridas.filter((c) => c.carrilId === 'nueva_funcion' && c.estado !== 'cancelada').length;
    if (topeSemanal != null && usadas >= topeSemanal) {
      emitir({ tipo: 'notificacion', areaId: 'gerencia', texto: `${nombre} llegó a su tope de la semana (${usadas} de ${topeSemanal}): la siguiente corrida espera a la próxima semana.` });
      return;
    }
  }
}

async function correrCorrida(n: number, primera: boolean, tituloNuevo: string, emitir: Emitir) {
  const id = `c-${n}`;
  const num = numeroCorrida(id);
  corridasGuiadas.add(id);
  const actualizar = (cambios: Partial<Corrida>) => emitir({ tipo: 'corrida.actualizada', corrida: { ...corridaDe(id), ...cambios } });
  const nota = (areaId: AreaId, texto: string, etiqueta?: 'IMPORTANTE' | 'DECISIÓN') => emitir({ tipo: 'notificacion', areaId, texto, etiqueta });
  const poner = (pid: string, estado: EstadoPersonaje, ahora: string) => ponerA(pid, estado, ahora, id).forEach(emitir);
  const trabaja = (pid: string, accion: string, areaId: AreaId) => poner(pid, 'trabajando', `${accion} del paso ${areaCorta(areaId)} · corrida ${num}`);
  /** Lleva el trabajo al área siguiente y espera a que deje la carpeta en la bandeja. */
  const llevar = async (pid: string, origen: AreaId, destino: AreaId) => {
    emitir({ tipo: 'personaje.mover', id: pid, origenAreaId: origen, destinoAreaId: destino });
    descansar(pid).forEach(emitir); // se aplica cuando vuelva a su puesto
    await hasta(() => s().personajes[pid]?.estado !== 'en_transito', 45_000);
  };

  let titulo: string;
  if (primera) {
    titulo = s().peticiones.find((p) => p.id === corridaDe(id).peticionId)?.texto ?? 'Nueva función';
  } else {
    titulo = tituloNuevo;
    const peticionId = `pet-g${n}`;
    emitir({
      tipo: 'peticion.actualizada',
      peticion: { id: peticionId, texto: titulo, modo: 'ajuste', archivos: [], repo: REPO, carrilId: 'nueva_funcion', areaDestinoId: 'producto', estado: 'en_curso', fecha: ahora() },
    });
    emitir({
      tipo: 'corrida.actualizada',
      corrida: { id, carrilId: 'nueva_funcion', peticionId, repo: REPO, rama: `factory/nueva-funcion-${n}`, pasoActual: 0, intentosPaso: 0, estado: 'en_curso', tokens: 25_000, inicio: ahora() },
    });
    nota('gerencia', `Corrida ${num} iniciada: «${titulo}» (${carrilPorId.nueva_funcion.nombre}). Juan armó el brief.`);
    trabaja('juan', 'lleva el brief', 'gerencia');
  }
  // Juan lleva el brief a RevOps, donde empieza la validación de Jimena.
  nota('gerencia', `Juan lleva la corrida ${num} a RevOps.`);
  await llevar('juan', 'gerencia', 'revops');

  let prNumero: number | null = null;
  let i = ETAPAS.findIndex((e) => e.pasoId === 'nf-demanda');
  while (i < ETAPAS.length) {
    const etapa = ETAPAS[i];
    const paso = ruta[indice(etapa.pasoId)];
    const siguiente = ETAPAS[i + 1] ? ruta[indice(ETAPAS[i + 1].pasoId)] : undefined;

    // Tu aprobación de la spec: la corrida se detiene hasta que elijas.
    if (etapa.pasoId === 'nf-aprob-spec') {
      actualizar({ pasoActual: indice(etapa.pasoId), estado: 'esperando_aprobacion' });
      const decision: Decision = {
        id: `d-spec-${n}`, tipo: 'aprobar_spec', titulo: `Aprobar la spec: ${titulo}`,
        contexto: `Tiffanni escribió los criterios Dado / Cuando / Entonces y Carolina el diseño. Corrida ${num} en portal-clientes.`,
        areaOrigenId: 'producto', corridaId: id, prioridad: 'alta', estado: 'pendiente', creada: ahora(),
        opciones: [{ id: 'aprobar', texto: 'Aprobar', accion: 'aprobar_paso' }, { id: 'cambios', texto: 'Pedir cambios', accion: 'pedir_cambios' }],
      };
      emitir({ tipo: 'decision.nueva', decision });
      poner('tiffanni', 'esperando', `espera tu aprobación de la spec del paso Producto y Diseño · corrida ${num}`);
      const accion = await esperarDecision(decision.id);
      if (accion === 'pedir_cambios') {
        nota('producto', `Corrida ${num} vuelve a Producto y Diseño: cambios pedidos en la spec.`);
        i = ETAPAS.findIndex((e) => e.pasoId === 'nf-spec');
        continue;
      }
      nota('producto', `Corrida ${num}: spec aprobada, Tiffanni la lleva a Calidad.`, 'IMPORTANTE');
      actualizar({ pasoActual: indice('nf-pruebas'), estado: 'en_curso' });
      poner('tiffanni', 'trabajando', `lleva la spec aprobada del paso Producto y Diseño · corrida ${num}`);
      await llevar('tiffanni', 'producto', 'qa');
      i++;
      continue;
    }

    // Tu fusión del PR: la corrida se detiene hasta que elijas.
    if (etapa.pasoId === 'nf-fusion') {
      actualizar({ pasoActual: indice(etapa.pasoId), estado: 'esperando_aprobacion' });
      const pr = s().prs.find((x) => x.numero === prNumero)!;
      const decision: Decision = {
        id: `d-pr-${pr.numero}-${Date.now().toString(36)}`, tipo: 'revisar_pr', titulo: `Revisar el PR #${pr.numero}: ${titulo}`,
        contexto: `Luisa abrió el PR con el CI en verde. Nueva función en portal-clientes, corrida ${num}.`,
        areaOrigenId: 'devsecops', corridaId: id, prUrl: pr.url, prioridad: 'alta', estado: 'pendiente', creada: ahora(),
        opciones: [
          { id: 'fusionar', texto: 'Fusionar', accion: 'aprobar_paso' },
          { id: 'cambios', texto: 'Pedir cambios', accion: 'pedir_cambios' },
          { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' },
        ],
      };
      emitir({ tipo: 'decision.nueva', decision });
      poner('luisa', 'esperando', `espera que fusiones el PR #${pr.numero} del paso DevSecOps · corrida ${num}`);
      const accion = await esperarDecision(decision.id);
      if (accion === 'pedir_cambios') {
        emitir({ tipo: 'pr.actualizado', pr: { ...pr, estado: 'cambios' } });
        nota('devsecops', `Corrida ${num} vuelve a Desarrollo: cambios pedidos en el PR #${pr.numero}.`, 'IMPORTANTE');
        actualizar({ pasoActual: indice('nf-backend'), estado: 'en_curso' });
        poner('luisa', 'trabajando', `lleva los cambios pedidos del paso DevSecOps · corrida ${num}`);
        await llevar('luisa', 'devsecops', 'desarrollo');
        i = ETAPAS.findIndex((e) => e.pasoId === 'nf-backend');
        continue;
      }
      descansar('luisa').forEach(emitir);
      if (accion === 'cancelar_corrida') {
        emitir({ tipo: 'pr.actualizado', pr: { ...pr, estado: 'cerrado' } });
        actualizar({ estado: 'cancelada', fin: ahora() });
      } else {
        emitir({ tipo: 'pr.actualizado', pr: { ...pr, estado: 'fusionado', fusionado: ahora() } });
        actualizar({ pasoActual: indice(etapa.pasoId), estado: 'terminada', fin: ahora() });
      }
      const peticion = s().peticiones.find((p) => p.id === corridaDe(id).peticionId);
      if (peticion) emitir({ tipo: 'peticion.actualizada', peticion: { ...peticion, estado: 'terminada' } });
      corridasGuiadas.delete(id);
      return;
    }

    // Paso de trabajo: quienes lo hacen se ponen a trabajar con una burbuja de lo que hacen.
    actualizar({ pasoActual: indice(etapa.pasoId), estado: 'en_curso', tokens: corridaDe(id).tokens + 20_000 + Math.round(Math.random() * 15_000) });
    for (const [pid, accion] of etapa.trabajan) trabaja(pid, accion, paso.areaId);
    // El detalle de cada paso queda en En vivo del área; Actividad solo muestra hitos.
    await esperar(etapa.segundos * 1000);

    // Luisa abre el PR: GitHub corre el CI y queda listo para revisar.
    if (etapa.pasoId === 'nf-pr') {
      const previo = prNumero !== null ? s().prs.find((x) => x.numero === prNumero) : undefined;
      prNumero ??= Math.max(...s().prs.map((x) => x.numero)) + 1;
      const pr: PullRequest = previo
        ? { ...previo, estado: 'abierto', ci: 'pendiente' }
        : { numero: prNumero, titulo, repo: REPO, url: `https://github.com/${REPO}/pull/${prNumero}`, rama: corridaDe(id).rama ?? `factory/nueva-funcion-${n}`, corridaId: id, estado: 'abierto', ci: 'pendiente', abierto: ahora() };
      emitir({ tipo: 'pr.actualizado', pr });
      nota('devsecops', `PR #${pr.numero} abierto en portal-clientes (corrida ${num}); el CI está corriendo.`);
      await esperar(4000);
      emitir({ tipo: 'pr.actualizado', pr: { ...pr, ci: 'verde' } });
      actualizar({ prUrl: pr.url, ci: 'verde' });
    }

    // Al terminar el paso: si el siguiente es de otra área, alguien lleva el trabajo a su bandeja.
    const cambiaDeArea = siguiente && siguiente.areaId !== paso.areaId && siguiente.areaId !== 'gerencia';
    const continua = new Set(ETAPAS[i + 1]?.trabajan.map(([pid]) => pid));
    for (const [pid] of etapa.trabajan) {
      if (pid === etapa.lleva && cambiaDeArea) continue;
      if (!continua.has(pid)) descansar(pid).forEach(emitir);
    }
    if (cambiaDeArea && etapa.lleva) {
      nota(paso.areaId, `${s().personajes[etapa.lleva]?.nombre} lleva la corrida ${num} a ${areaCorta(siguiente.areaId)}.`);
      await llevar(etapa.lleva, paso.areaId, siguiente.areaId);
    }
    i++;
  }
}

/** Espera a que Johan resuelva la decisión y devuelve la acción elegida. */
async function esperarDecision(decisionId: string): Promise<AccionDecision | undefined> {
  await hasta(() => s().decisiones.find((d) => d.id === decisionId)?.estado !== 'pendiente');
  const d = s().decisiones.find((x) => x.id === decisionId);
  return d?.opciones.find((o) => o.id === d.eleccion)?.accion;
}
