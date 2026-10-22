// Adaptador de entrada: la consulta a GitHub cada 5 minutos (en el PC es la única fuente; el
// webhook se activa en la fase 10) y la revisión de alertas cada minuto y justo después de cada
// consulta, para que la alerta de un token inválido llegue al arrancar.
import type { ResultadoSincronizacion } from '../../application/sincronizar-github';

const CADA_CONSULTA_MS = 5 * 60_000;
const CADA_ALERTAS_MS = 60_000;

export function iniciarScheduler({ sincronizar, revisarAlertas, avisar = () => {} }: {
  sincronizar: () => Promise<ResultadoSincronizacion>;
  revisarAlertas: () => void;
  avisar?: (mensaje: string) => void;
}) {
  let corriendo = false;
  const alertas = () => {
    try { revisarAlertas(); } catch (e) { avisar(`Alertas: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const consultar = async () => {
    if (corriendo) return;
    corriendo = true;
    try {
      const r = await sincronizar();
      for (const e of r.errores) avisar(`GitHub: ${e}`);
    } catch (e) {
      avisar(`GitHub: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      corriendo = false;
    }
    alertas();
  };

  const primera = setTimeout(consultar, 0);
  const consulta = setInterval(consultar, CADA_CONSULTA_MS);
  const revision = setInterval(alertas, CADA_ALERTAS_MS);
  return () => {
    clearTimeout(primera);
    clearInterval(consulta);
    clearInterval(revision);
  };
}
