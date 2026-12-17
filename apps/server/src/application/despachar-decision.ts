// Caso de uso: Johan elige una opción de una tarjeta (POST /api/decisiones/:id). El despachador
// busca el caso de uso de esa acción y lo ejecuta; las acciones de fases posteriores responden
// con su fase (la misma tabla que usa la interfaz, en @jt/shared). Nunca se resuelve una sola.
import { accionPendiente, type AccionDecision, type Decision } from '@jt/shared';
import { memoriaDeDecision } from '../domain/ia/memorias';
import { contadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';

export type ResultadoDecision =
  | { ok: true }
  | { ok: false; codigo: 'no_existe' | 'ya_resuelta' | 'opcion_invalida' | 'fallo'; mensaje: string }
  | { ok: false; codigo: 'no_disponible'; mensaje: string; fase: number };

/** Lo que deja un caso de uso: cómo queda la decisión y qué pasó, para el historial. */
export interface Efecto {
  estado: 'resuelta' | 'archivada';
  resultado: string;
}

/** Casos de uso de las acciones conectadas en esta fase. */
const CASOS: Partial<Record<AccionDecision, (d: Decision) => Efecto>> = {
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
};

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
    const opcion = d.opciones.find((o) => o.id === opcionId);
    if (!opcion) return { ok: false, codigo: 'opcion_invalida', mensaje: 'La opción no existe en esta decisión.' };

    // "Propuestas de la junta": cada propuesta tiene sus botones (item:<id>:<acción>).
    const item = opcionId.startsWith('item:') ? d.items?.find((i) => i.id === opcionId.split(':')[1]) : undefined;
    if (opcionId.startsWith('item:') && !item) return { ok: false, codigo: 'opcion_invalida', mensaje: 'Esa propuesta no está en la tarjeta.' };
    if (item && item.estado !== 'pendiente') return { ok: false, codigo: 'ya_resuelta', mensaje: 'Esa propuesta ya está archivada.' };

    // Responder las preguntas de Juan se hace en el brief de la petición (POST /api/peticiones/:id/brief).
    if (opcion.accion === 'responder_brief') return { ok: false, codigo: 'opcion_invalida', mensaje: 'Responde desde el brief de la petición.' };
    const pendiente = accionPendiente(d.tipo, opcion.accion);
    const caso = casos[opcion.accion];
    if (pendiente || !caso) {
      const { fase, motivo } = pendiente ?? { fase: 11, motivo: 'Esta acción todavía no está conectada.' };
      return { ok: false, codigo: 'no_disponible', fase, mensaje: motivo };
    }

    const ahora = reloj.ahora();
    if (item) {
      const items = d.items!.map((i) => (i.id === item.id ? { ...i, estado: 'archivada' as const } : i));
      // Mientras queden propuestas o preguntas pendientes, la tarjeta sigue en la bandeja.
      if (items.some((i) => i.estado === 'pendiente') || d.preguntas?.length) {
        const actualizada: Decision = { ...d, items };
        almacen.guardar({
          decisiones: [actualizada],
          eventos: [{ tipo: 'decision.item_archivado', payload: { id, itemId: item.id }, fecha: ahora }],
        });
        publicador.publicar({ tipo: 'decision.actualizada', decision: actualizada });
        return { ok: true };
      }
      d.items = items;
    }
    let efecto: Efecto;
    try {
      efecto = item ? { estado: 'archivada' as const, resultado: 'Johan archivó todas las propuestas.' } : await caso(d, instruccion);
    } catch (e) {
      // El caso no se pudo hacer (por ejemplo, GitHub no dejó fusionar): la tarjeta sigue pendiente.
      return { ok: false, codigo: 'fallo', mensaje: e instanceof Error ? e.message : String(e) };
    }
    const { estado, resultado } = efecto;
    // Mientras el caso trabajaba, la tarjeta pudo cerrarse por un evento real (el PR fusionado).
    if (almacen.leerDecisiones().find((x) => x.id === id)?.estado !== 'pendiente') return { ok: true };
    const resuelta: Decision = { ...d, estado, eleccion: opcionId, resueltaEn: ahora, resultado };
    // La decisión queda como memoria del coordinador del área afectada (sección Memoria).
    const coordinador = deps.coordinadorDe?.(d.areaOrigenId);
    almacen.guardar({
      decisiones: [resuelta],
      memorias: coordinador ? [memoriaDeDecision(resuelta, coordinador, `m-${deps.nuevoId()}`)] : [],
      eventos: [{ tipo: 'decision.resuelta', payload: { id, opcionId, accion: opcion.accion, estado, resultado }, fecha: ahora }],
    });
    publicador.publicar({ tipo: 'decision.resuelta', id, estado, eleccion: opcionId, accion: opcion.accion, resultado, resueltaEn: ahora });
    publicador.publicar({ tipo: 'metricas.actualizadas', ...contadores(almacen, ahora, alertas) });
    return { ok: true };
  };
}
