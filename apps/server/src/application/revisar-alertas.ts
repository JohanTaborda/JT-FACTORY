// Caso de uso: cada minuto, y justo después de cada consulta a GitHub, se revisan las reglas que
// dependen del paso del tiempo o del token (un PR que pasa los 2 días, una decisión que pasa las
// 24 h, PRs estancados, los tokens de GitHub y Claude, el uso del plan y el respaldo nocturno).
// Solo avisa cuando algo cambia.
import { revisarAlertas } from '../domain/office/engine';
import type { EstadoRespaldo } from '../domain/respaldos';
import { AJUSTE_RESPALDO } from './respaldar-base';
import { consumoDeLaSemana, contadores } from './consultar-metricas';
import type { DepsOficina } from './dependencias';
import type { MonitorClaude } from './ia/monitor-claude';
import type { MonitorGithub } from './monitor-github';
import { aplicarCambios } from './procesar-evento-pr';

export function crearRevisarAlertas(deps: DepsOficina, monitor: Pick<MonitorGithub, 'acceso'>, claude?: Pick<MonitorClaude, 'acceso'>) {
  const { almacen, publicador, reloj, alertas, nuevoId } = deps;
  /** Lo último que se avisó, sin la fecha (que cambia cada minuto). */
  const huella = () => {
    const { metricas, niveles } = contadores(almacen, reloj.ahora(), alertas);
    return JSON.stringify({ ...metricas, fecha: '', niveles });
  };
  let ultima = huella();

  return () => {
    const estado = { prs: almacen.leerPrs(), decisiones: almacen.leerDecisiones() };
    const ahora = reloj.ahora();
    const { porcentaje, semana } = consumoDeLaSemana(almacen, ahora, alertas);
    const respaldo = almacen.leerAjuste<EstadoRespaldo>(AJUSTE_RESPALDO);
    const cambios = revisarAlertas(estado, { ahora, alertas, nuevoId }, monitor.acceso(), { claude: claude?.acceso(), usoPlan: { porcentaje, semana }, respaldo });
    if (cambios.decisiones.length) {
      const resumen = cambios.decisiones.map((d) => ({ id: d.id, tipo: d.tipo, estado: d.estado, prioridad: d.prioridad }));
      aplicarCambios(deps, cambios, { tipo: 'alertas.revisadas', payload: resumen });
      ultima = huella();
      return;
    }
    const actual = huella();
    if (actual === ultima) return;
    ultima = actual;
    publicador.publicar({ tipo: 'metricas.actualizadas', ...contadores(almacen, reloj.ahora(), alertas) });
  };
}
