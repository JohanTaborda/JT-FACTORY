// Caso de uso: Johan elige una opción de una tarjeta (POST /api/decisiones/:id). El servidor
// ejecuta la acción real; las que dependen de fases posteriores responden con su fase.
import type { Decision } from '@jt/shared';
import { estadoContadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';

export type ResultadoDecision =
  | { ok: true }
  | { ok: false; codigo: 'no_existe' | 'ya_resuelta' | 'opcion_invalida'; mensaje: string }
  | { ok: false; codigo: 'no_disponible'; mensaje: string; fase: number };

export function crearResolverDecision({ almacen, publicador, reloj, alertas }: DepsOficina) {
  return (id: string, opcionId: string): ResultadoDecision => {
    const d = almacen.leerDecisiones().find((x) => x.id === id);
    if (!d) return { ok: false, codigo: 'no_existe', mensaje: 'La decisión no existe.' };
    if (d.estado !== 'pendiente') return { ok: false, codigo: 'ya_resuelta', mensaje: 'La decisión ya se resolvió.' };
    const opcion = d.opciones.find((o) => o.id === opcionId);
    if (!opcion) return { ok: false, codigo: 'opcion_invalida', mensaje: 'La opción no existe en esta decisión.' };

    if (opcion.accion === 'aprobar_paso' && d.tipo === 'revisar_pr') {
      return { ok: false, codigo: 'no_disponible', fase: 11, mensaje: 'Fusiónalo en GitHub: el token de esta fase es de solo lectura.' };
    }
    if (opcion.accion !== 'archivar') {
      return { ok: false, codigo: 'no_disponible', fase: 8, mensaje: 'Esta acción se conecta en la fase 8.' };
    }

    const ahora = reloj.ahora();
    const archivada: Decision = { ...d, estado: 'archivada', eleccion: opcionId, resueltaEn: ahora };
    almacen.guardar({
      decisiones: [archivada],
      eventos: [{ tipo: 'decision.resuelta', payload: { id, opcionId, accion: opcion.accion }, fecha: ahora }],
    });
    publicador.publicar({ tipo: 'decision.resuelta', id, eleccion: opcionId, accion: opcion.accion });
    publicador.publicar({ tipo: 'metricas.actualizadas', ...estadoContadores(almacen, ahora, alertas) });
    return { ok: true };
  };
}
