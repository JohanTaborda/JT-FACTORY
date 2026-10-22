// Caso de uso: cada minuto, y justo después de cada consulta a GitHub, se revisan las reglas que
// dependen del paso del tiempo o del token (un PR que pasa los 2 días, una decisión que pasa las
// 24 h, PRs estancados, el token de GitHub). Solo avisa cuando algo cambia.
import { revisarAlertas } from '../domain/office/engine';
import { estadoContadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';
import type { MonitorGithub } from './monitor-github';
import { aplicarCambios } from './procesar-evento-pr';

export function crearRevisarAlertas(deps: DepsOficina, monitor: Pick<MonitorGithub, 'acceso'>) {
  const { almacen, publicador, reloj, alertas, nuevoId } = deps;
  /** Lo último que se avisó, sin la fecha (que cambia cada minuto). */
  const huella = () => {
    const { metricas, niveles } = estadoContadores(almacen, reloj.ahora(), alertas);
    return JSON.stringify({ ...metricas, fecha: '', niveles });
  };
  let ultima = huella();

  return () => {
    const estado = { prs: almacen.leerPrs(), decisiones: almacen.leerDecisiones() };
    const cambios = revisarAlertas(estado, { ahora: reloj.ahora(), alertas, nuevoId }, monitor.acceso());
    if (cambios.decisiones.length) {
      const resumen = cambios.decisiones.map((d) => ({ id: d.id, tipo: d.tipo, estado: d.estado, prioridad: d.prioridad }));
      aplicarCambios(deps, cambios, { tipo: 'alertas.revisadas', payload: resumen });
      ultima = huella();
      return;
    }
    const actual = huella();
    if (actual === ultima) return;
    ultima = actual;
    publicador.publicar({ tipo: 'metricas.actualizadas', ...estadoContadores(almacen, reloj.ahora(), alertas) });
  };
}
