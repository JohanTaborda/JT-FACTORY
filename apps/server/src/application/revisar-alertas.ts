// Caso de uso: cada minuto se revisan las reglas que dependen del paso del tiempo (un PR que
// pasa los 2 días, una decisión que pasa las 24 h). Solo avisa cuando algo cambia.
import { revisarAlertas } from '../domain/office/engine';
import { estadoContadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';
import { aplicarCambios } from './procesar-evento-pr';

export function crearRevisarAlertas(deps: DepsOficina) {
  const { almacen, publicador, reloj, alertas, nuevoId } = deps;
  /** Lo último que se avisó, sin la fecha (que cambia cada minuto). */
  const huella = () => {
    const { metricas, niveles } = estadoContadores(almacen, reloj.ahora(), alertas);
    return JSON.stringify({ ...metricas, fecha: '', niveles });
  };
  let ultima = huella();

  return () => {
    const estado = { prs: almacen.leerPrs(), decisiones: almacen.leerDecisiones() };
    const cambios = revisarAlertas(estado, { ahora: reloj.ahora(), alertas, nuevoId });
    if (cambios.decisiones.length) {
      aplicarCambios(deps, cambios, { tipo: 'alertas.revisadas', payload: cambios.decisiones.map((d) => ({ id: d.id, prioridad: d.prioridad })) });
      ultima = huella();
      return;
    }
    const actual = huella();
    if (actual === ultima) return;
    ultima = actual;
    publicador.publicar({ tipo: 'metricas.actualizadas', ...estadoContadores(almacen, reloj.ahora(), alertas) });
  };
}
