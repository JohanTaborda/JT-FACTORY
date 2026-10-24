// Respaldo nocturno de SQLite (sección "Respaldos y monitoreo"): una copia por noche con la fecha
// de Bogotá en el nombre, solo las últimas 7, y una alerta cuando falla varias noches seguidas.
import type { Alertas } from '@jt/shared';
import { CLAVES_ALERTA, type AlertaCalculada } from './office/alerts';

const NOCTURNO = /^fabrica-\d{4}-\d{2}-\d{2}\.db$/;
export const RESPALDOS_CONSERVADOS = 7;

export const nombreRespaldo = (fecha: string) => `fabrica-${fecha.slice(0, 10)}.db`;

/** Los respaldos nocturnos que sobran (del más nuevo al más viejo, se quedan los primeros `conservar`). */
export const respaldosABorrar = (archivos: string[], conservar = RESPALDOS_CONSERVADOS) =>
  archivos.filter((a) => NOCTURNO.test(a)).sort().reverse().slice(conservar);

export interface ResultadoRespaldo {
  fecha: string;
  ok: boolean;
  archivo?: string;
  error?: string;
}

/** Lo que se guarda del respaldo (en ajustes): el último resultado y la racha de noches fallidas. */
export interface EstadoRespaldo {
  fallosSeguidos: number;
  /** La primera noche de la racha de fallos: identifica la alerta. */
  primerFallo?: string;
  ultimo: ResultadoRespaldo;
}

export function estadoTrasRespaldo(previo: EstadoRespaldo | null, r: ResultadoRespaldo): EstadoRespaldo {
  if (r.ok) return { fallosSeguidos: 0, ultimo: r };
  const enRacha = !!previo?.fallosSeguidos;
  return { fallosSeguidos: (previo?.fallosSeguidos ?? 0) + 1, primerFallo: enRacha ? previo.primerFallo : r.fecha, ultimo: r };
}

/**
 * Tras `respaldoNochesFallidas` noches seguidas sin respaldo llega una alerta. La condición es la
 * racha: archivada no vuelve hasta que empiece otra, y se cierra sola con el siguiente respaldo.
 */
export function alertaRespaldo(estado: EstadoRespaldo, a: Alertas): AlertaCalculada | null {
  if (estado.fallosSeguidos < a.respaldoNochesFallidas) return null;
  return {
    clave: CLAVES_ALERTA.respaldo,
    condicion: `desde:${estado.primerFallo}`,
    titulo: `El respaldo nocturno de la base falló ${estado.fallosSeguidos} noches seguidas`,
    contexto: `Desde el ${estado.primerFallo?.slice(0, 10)} no hay copia nueva de la base. Último error: ${estado.ultimo.error ?? 'sin detalle'}. `
      + 'Revisa el espacio en disco y la carpeta DIR_RESPALDOS en el servidor.',
    prioridad: 'alta',
    areaOrigenId: 'devsecops',
  };
}
