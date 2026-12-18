// Cola de corridas (sección "Carriles y agentes"): como máximo 2 trabajando a la vez, un tope de
// corridas por semana solo si el carril lo tiene (hoy ninguno) y pausa cuando el uso del plan llega al 100 %. Decide quién
// sale de la cola y por qué esperan las demás; no ejecuta nada.
import type { Carril, Corrida } from '@jt/shared';
import { lunesDe, numeroDeCorrida } from '@jt/shared';

export interface ReglasCola {
  /** Corridas trabajando a la vez (2). */
  maxEnCurso: number;
  carriles: Carril[];
  /** El uso del plan llegó al tope de la semana. */
  enPausa: boolean;
  /** Por qué el paso actual de una corrida todavía no se puede ejecutar; null si se puede. */
  pasoPendiente?: (c: Corrida) => string | null;
  /** Lugares ocupados por trabajo que no es una corrida (la revisión de Auditoría). */
  ocupadosFuera?: number;
}

export interface PlanCola {
  /** Las que salen de la cola ahora, en orden. */
  iniciar: string[];
  /** Por qué espera cada una que sigue en la cola (solo las que cambiaron de motivo). */
  esperas: Record<string, string>;
}

export const ESPERA_PAUSA = 'El uso del plan llegó al tope de la semana: los carriles siguen cuando se renueve el lunes.';
const esperaTope = (c: Carril) => `${c.nombre} llegó a su tope de ${c.topeSemanal} corridas esta semana: sigue el lunes.`;
const esperaLugar = (max: number) => `Ya hay ${max} corridas en curso: sigue cuando termine una.`;
export const ESPERA_AUDITORIA = 'Martín está haciendo la revisión de Auditoría y ocupa un lugar: sigue cuando termine.';
export const ESPERA_RETOMA = 'La fábrica se reinició a mitad del paso: se retoma desde ese paso.';

export function planificarCola(corridas: Corrida[], ahora: string, reglas: ReglasCola): PlanCola {
  const lunes = lunesDe(ahora);
  let enCurso = corridas.filter((c) => c.estado === 'en_curso').length;
  // Cuántas arrancaron esta semana en cada carril (las que nunca arrancaron no cuentan).
  const arrancadas = new Map<string, number>();
  for (const c of corridas) if (c.arranque && c.arranque >= lunes) arrancadas.set(c.carrilId, (arrancadas.get(c.carrilId) ?? 0) + 1);

  const plan: PlanCola = { iniciar: [], esperas: {} };
  const esperar = (c: Corrida, motivo: string) => { if (c.motivoEspera !== motivo) plan.esperas[c.id] = motivo; };
  const enCola = corridas.filter((c) => c.estado === 'en_cola')
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || numeroDeCorrida(a.id) - numeroDeCorrida(b.id));

  for (const c of enCola) {
    if (reglas.enPausa) { esperar(c, ESPERA_PAUSA); continue; }
    const pendiente = reglas.pasoPendiente?.(c);
    if (pendiente) { esperar(c, pendiente); continue; }
    const carril = reglas.carriles.find((x) => x.id === c.carrilId);
    const cuentaNueva = !c.arranque || c.arranque < lunes;
    if (carril?.topeSemanal != null && cuentaNueva && (arrancadas.get(c.carrilId) ?? 0) >= carril.topeSemanal) { esperar(c, esperaTope(carril)); continue; }
    if (enCurso + (reglas.ocupadosFuera ?? 0) >= reglas.maxEnCurso) { esperar(c, reglas.ocupadosFuera && enCurso < reglas.maxEnCurso ? ESPERA_AUDITORIA : esperaLugar(reglas.maxEnCurso)); continue; }
    plan.iniciar.push(c.id);
    enCurso++;
    if (cuentaNueva) arrancadas.set(c.carrilId, (arrancadas.get(c.carrilId) ?? 0) + 1);
  }
  return plan;
}

/** Al arrancar la fábrica: lo que estaba trabajando vuelve a la cola en el mismo paso. */
export const retomarCorridas = (corridas: Corrida[]): Corrida[] =>
  corridas.filter((c) => c.estado === 'en_curso').map((c) => ({ ...c, estado: 'en_cola', motivoEspera: ESPERA_RETOMA }));

/** El id de la corrida siguiente: "c-" y el número que sigue al mayor. */
export const siguienteIdCorrida = (corridas: Pick<Corrida, 'id'>[]) => `c-${Math.max(0, ...corridas.map((c) => numeroDeCorrida(c.id))) + 1}`;
