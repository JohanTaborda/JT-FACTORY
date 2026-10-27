// Adaptador de entrada: las tareas periódicas.
// - La consulta a GitHub cada 5 minutos (en el servidor es el respaldo del webhook) y la revisión
//   de alertas cada minuto y justo después de cada consulta, para que la alerta de un token
//   inválido llegue al arrancar.
// - El respaldo nocturno de la base a las 3:00 de Bogotá y el aviso de vida cada 5 minutos.
import type { Salud } from '../../application/salud';
import type { ResultadoSincronizacion } from '../../application/sincronizar-github';
import type { AvisoVida } from '../../ports/aviso-vida';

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
      for (const e of [...r.errores, ...(r.avisos ?? [])]) avisar(`GitHub: ${e}`);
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

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
/** Bogotá está en UTC-5 todo el año (sin horario de verano). */
const BOGOTA_MS = -5 * HORA_MS;
const CADA_AVISO_VIDA_MS = 5 * 60_000;
const HORA_RESPALDO = 3;

/** Milisegundos hasta la próxima vez que sean las `hora`:00 en Bogotá (si es justo ahora, mañana). */
export function msHastaLas(hora: number, ahoraMs: number): number {
  const local = ahoraMs + BOGOTA_MS;
  const objetivo = Math.floor(local / DIA_MS) * DIA_MS + hora * HORA_MS;
  return (objetivo > local ? objetivo : objetivo + DIA_MS) - local;
}

export function iniciarTareasServidor({ respaldar, avisoVida, salud, avisar = () => {} }: {
  respaldar: () => Promise<unknown>;
  /** Sin HEALTHCHECK_URL no hay aviso de vida. */
  avisoVida?: AvisoVida | null;
  salud: () => Salud;
  avisar?: (mensaje: string) => void;
}) {
  const motivo = (e: unknown) => (e instanceof Error ? e.message : String(e));
  let nocturno: ReturnType<typeof setTimeout>;
  // Cada noche se vuelve a calcular la espera, así no se corre con el tiempo.
  const programarRespaldo = () => {
    nocturno = setTimeout(async () => {
      try { await respaldar(); } catch (e) { avisar(`Respaldo: ${motivo(e)}`); }
      programarRespaldo();
    }, msHastaLas(HORA_RESPALDO, Date.now()));
  };
  programarRespaldo();

  const vida = async () => {
    try { await avisoVida?.avisar(salud().estado === 'ok'); } catch (e) { avisar(`Aviso de vida: ${motivo(e)}`); }
  };
  const primera = avisoVida ? setTimeout(vida, 0) : undefined;
  const cadaVida = avisoVida ? setInterval(vida, CADA_AVISO_VIDA_MS) : undefined;

  return () => {
    clearTimeout(nocturno);
    clearTimeout(primera);
    clearInterval(cadaVida);
  };
}
