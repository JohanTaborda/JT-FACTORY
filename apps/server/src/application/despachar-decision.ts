// Caso de uso: Johan elige una opción de una tarjeta (POST /api/decisiones/:id). El despachador
// busca el caso de uso de esa acción y lo ejecuta; las acciones de fases posteriores responden
// con su fase (la misma tabla que usa la interfaz, en @jt/shared). Nunca se resuelve una sola.
import { accionPendiente, opcionesDecision, type AccionDecision, type Decision, type ItemPropuesta, type Memoria } from '@jt/shared';
import { memoriaDeDecision, memoriaDePropuesta, type DesenlacePropuesta } from '../domain/ia/memorias';
import { contadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';

export type ResultadoDecision =
  | { ok: true }
  | { ok: false; codigo: 'no_existe' | 'ya_resuelta' | 'opcion_invalida' | 'fallo'; mensaje: string }
  | { ok: false; codigo: 'no_disponible'; mensaje: string; fase?: number };

/** Lo que deja un caso de uso: cómo queda la decisión y qué pasó, para el historial. */
export interface Efecto {
  estado: 'resuelta' | 'archivada';
  resultado: string;
}

/** Casos de uso de las acciones conectadas en esta fase. */
const CASOS: Partial<Record<AccionDecision, (d: Decision, instruccion?: string) => Efecto>> = {
  // Archivar quita la tarjeta y deja de contar en Esperan a Johan. Un PR vuelve con commits
  // nuevos; una alerta, solo si cambia su condición.
  archivar: (d) => ({
    estado: 'archivada',
    resultado: d.tipo === 'revisar_pr' ? 'Archivada por Johan: vuelve si el PR recibe commits nuevos.'
      : d.tipo === 'alerta' ? 'Archivada por Johan: vuelve solo si cambia su condición.'
      : 'Archivada por Johan.',
  }),
  // "Ya la atendí": Johan la resolvió por fuera (por ejemplo, revisó los PRs en GitHub).
  atender: () => ({ estado: 'resuelta', resultado: 'Atendida por Johan.' }),
  // La propuesta de un personaje: Johan la aprueba, la rechaza (con su motivo, si lo da) o la pasa a
  // una petición (el despachador ya comprobó que la petición existe).
  aprobar_propuesta: () => ({ estado: 'resuelta', resultado: 'Johan aprobó la propuesta.' }),
  rechazar_propuesta: (_d, motivo) => ({ estado: 'resuelta', resultado: `Johan rechazó la propuesta.${motivo ? ` Motivo: ${motivo}` : ''}` }),
  crear_peticion: (_d, peticionId) => ({ estado: 'resuelta', resultado: `Pasó a la petición ${peticionId}.` }),
};

/** El estado de una propuesta de junta según el botón (una por una no se archiva: se rechaza). */
const ESTADO_ITEM: Partial<Record<AccionDecision, ItemPropuesta['estado']>> = {
  aprobar_propuesta: 'aprobada', rechazar_propuesta: 'rechazada', crear_peticion: 'peticion',
};

/** Qué hizo Johan con una propuesta, para la memoria de su autor (archivar no deja memoria). */
function desenlace(accion: AccionDecision, texto: string | undefined): DesenlacePropuesta | null {
  if (accion === 'aprobar_propuesta') return { accion };
  if (accion === 'rechazar_propuesta') return { accion, ...(texto ? { motivo: texto } : {}) };
  if (accion === 'crear_peticion' && texto) return { accion, peticionId: texto };
  return null;
}

export interface DepsDespachar extends DepsOficina {
  /** Casos de uso de otras partes (por ejemplo, los carriles mueven el brief con "Seguir con supuestos"). */
  /** Casos de otros módulos (los carriles); pueden ser asíncronos (fusionar un PR en GitHub). */
  acciones?: Partial<Record<AccionDecision, (d: Decision, instruccion?: string) => Efecto | Promise<Efecto>>>;
}

export function crearDespacharDecision(deps: DepsDespachar) {
  const { almacen, publicador, reloj, alertas } = deps;
  const casos: Partial<Record<AccionDecision, (d: Decision, instruccion?: string) => Efecto | Promise<Efecto>>> = { ...CASOS, ...deps.acciones };
  /** `instruccion`: el texto de "Pedir cambios" (las demás opciones lo ignoran). */
  return async (id: string, opcionId: string, instruccion?: string): Promise<ResultadoDecision> => {
    const d = almacen.leerDecisiones().find((x) => x.id === id);
    if (!d) return { ok: false, codigo: 'no_existe', mensaje: 'La decisión no existe.' };
    if (d.estado !== 'pendiente') return { ok: false, codigo: 'ya_resuelta', mensaje: 'La decisión ya salió de la bandeja.' };
    // Las propuestas guardadas con los botones de antes reciben los de ahora.
    const opcion = opcionesDecision(d).find((o) => o.id === opcionId);
    if (!opcion) return { ok: false, codigo: 'opcion_invalida', mensaje: 'La opción no existe en esta decisión.' };

    // "Propuestas de la junta": cada propuesta tiene sus botones (item:<id>:<acción>).
    const item = opcionId.startsWith('item:') ? d.items?.find((i) => i.id === opcionId.split(':')[1]) : undefined;
    if (opcionId.startsWith('item:') && !item) return { ok: false, codigo: 'opcion_invalida', mensaje: 'Esa propuesta no está en la tarjeta.' };
    if (item && item.estado !== 'pendiente') return { ok: false, codigo: 'ya_resuelta', mensaje: 'Esa propuesta ya está resuelta.' };

    // El motivo de un rechazo o el id de la petición, sin espacios de más.
    const texto = instruccion?.trim() || undefined;
    // "Pedir a la oficina" se hace en Pedirle algo; al enviar, la petición cierra la propuesta.
    if (opcion.accion === 'crear_peticion' && (!texto || !almacen.leerPeticion(texto))) {
      return { ok: false, codigo: 'opcion_invalida', mensaje: 'Pídelo desde «Pedirle algo»: la propuesta se cierra al enviar la petición.' };
    }

    // Responder las preguntas de Juan se hace en el brief de la petición (POST /api/peticiones/:id/brief).
    if (opcion.accion === 'responder_brief') return { ok: false, codigo: 'opcion_invalida', mensaje: 'Responde desde el brief de la petición.' };
    const pendiente = accionPendiente(d.tipo, opcion.accion);
    const caso = casos[opcion.accion];
    if (pendiente || !caso) {
      const { fase, motivo } = pendiente ?? { motivo: 'Esta acción todavía no está conectada.' };
      return { ok: false, codigo: 'no_disponible', mensaje: motivo, ...(fase ? { fase } : {}) };
    }

    const ahora = reloj.ahora();
    // Lo que recuerda cada autor de la propuesta que Johan decidió.
    let memoriasAutores: Memoria[] = [];
    const fin = desenlace(opcion.accion, texto);
    if (item) {
      const estadoItem = ESTADO_ITEM[opcion.accion]!;
      const resuelto: ItemPropuesta = {
        ...item, estado: estadoItem,
        ...(estadoItem === 'rechazada' && texto ? { motivo: texto } : {}),
        ...(estadoItem === 'peticion' ? { peticionId: texto } : {}),
      };
      const items = d.items!.map((i) => (i.id === item.id ? resuelto : i));
      memoriasAutores = fin ? item.autores.map((a) => memoriaDePropuesta(item.texto, a, fin, d.prioridad, ahora, `m-${deps.nuevoId()}`)) : [];
      // Mientras queden propuestas o preguntas pendientes, la tarjeta sigue en la bandeja.
      if (items.some((i) => i.estado === 'pendiente') || d.preguntas?.length) {
        const actualizada: Decision = { ...d, items };
        almacen.guardar({
          decisiones: [actualizada],
          memorias: memoriasAutores,
          eventos: [{ tipo: 'decision.item_resuelto', payload: { id, itemId: item.id, estado: estadoItem }, fecha: ahora }],
        });
        publicador.publicar({ tipo: 'decision.actualizada', decision: actualizada });
        return { ok: true };
      }
      d.items = items;
    }
    let efecto: Efecto;
    try {
      efecto = item ? { estado: 'resuelta' as const, resultado: 'Johan resolvió todas las propuestas.' } : await caso(d, texto);
    } catch (e) {
      // El caso no se pudo hacer (por ejemplo, GitHub no dejó fusionar): la tarjeta sigue pendiente.
      return { ok: false, codigo: 'fallo', mensaje: e instanceof Error ? e.message : String(e) };
    }
    const { estado, resultado } = efecto;
    // Mientras el caso trabajaba, la tarjeta pudo cerrarse por un evento real (el PR fusionado).
    if (almacen.leerDecisiones().find((x) => x.id === id)?.estado !== 'pendiente') return { ok: true };
    const resuelta: Decision = { ...d, estado, eleccion: opcionId, resueltaEn: ahora, resultado };
    // La decisión queda como memoria del coordinador del área afectada (sección Memoria).
    // La propuesta de un personaje la recuerda su autor (y el coordinador, si es otra persona).
    const autor = !item ? d.propuesta?.autorId : undefined;
    if (autor && fin) memoriasAutores = [memoriaDePropuesta(d.propuesta!.texto, autor, fin, d.prioridad, ahora, `m-${deps.nuevoId()}`)];
    const coordinador = deps.coordinadorDe?.(d.areaOrigenId);
    const delCoordinador = coordinador && coordinador !== autor ? [memoriaDeDecision(resuelta, coordinador, `m-${deps.nuevoId()}`)] : [];
    almacen.guardar({
      decisiones: [resuelta],
      memorias: [...memoriasAutores, ...delCoordinador],
      eventos: [{ tipo: 'decision.resuelta', payload: { id, opcionId, accion: opcion.accion, estado, resultado }, fecha: ahora }],
    });
    publicador.publicar({ tipo: 'decision.resuelta', id, estado, eleccion: opcionId, accion: opcion.accion, resultado, resueltaEn: ahora });
    publicador.publicar({ tipo: 'metricas.actualizadas', ...contadores(almacen, ahora, alertas) });
    return { ok: true };
  };
}
