// Caso de uso: un evento de GitHub (de la consulta cada 5 minutos o del webhook) pasa por el
// motor, se guarda y se envía al navegador. Los dos adaptadores de entrada llegan aquí.
import { procesarEventoGithub, type Cambios, type EventoGithub } from '../domain/office/engine';
import { contadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';

/** Guarda los cambios del motor y los publica, con las métricas recalculadas. */
export function aplicarCambios(deps: DepsOficina, cambios: Cambios, evento?: { tipo: string; payload: unknown }) {
  const { almacen, publicador, reloj, alertas, nuevoId } = deps;
  const retirados = cambios.retirados ?? [];
  if (!cambios.prs.length && !cambios.decisiones.length && !cambios.mensajes.length && !retirados.length) return;
  almacen.guardar({
    prs: cambios.prs,
    decisiones: cambios.decisiones,
    actividad: cambios.actividad.map((a) => ({ ...a, id: `a-${nuevoId()}` })),
    eventos: evento ? [{ ...evento, fecha: reloj.ahora() }] : [],
    ...(retirados.length ? { borrar: { prs: retirados.map(({ repo, numero }) => ({ repo, numero })) } } : {}),
  });
  for (const m of cambios.mensajes) publicador.publicar(m);
  publicador.publicar({ tipo: 'metricas.actualizadas', ...contadores(almacen, reloj.ahora(), alertas) });
}

export function crearProcesarEventoPr(deps: DepsOficina) {
  return (evento: EventoGithub, opciones: { inicial?: boolean } = {}): Cambios => {
    const { almacen, reloj, alertas, nuevoId } = deps;
    const estado = { prs: almacen.leerPrs(), decisiones: almacen.leerDecisiones() };
    const cambios = procesarEventoGithub(estado, evento, { ahora: reloj.ahora(), alertas, nuevoId, inicial: opciones.inicial });
    aplicarCambios(deps, cambios, { tipo: `github.${evento.tipo}`, payload: evento });
    return cambios;
  };
}

export type ProcesarEventoPr = ReturnType<typeof crearProcesarEventoPr>;
