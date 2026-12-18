// Cálculos de la pestaña Números del celular, con los datos reales que ya trae la oficina.
import type { CarrilId, Corrida } from '@jt/shared';

export interface CorridasSemana { enCurso: number; enCola: number; esperan: number; terminadas: number; fallidas: number; canceladas: number }

/** Las abiertas por su estado y las cerradas desde el lunes de la semana. */
export function corridasDeLaSemana(corridas: Corrida[], semana: string): CorridasSemana {
  const r: CorridasSemana = { enCurso: 0, enCola: 0, esperan: 0, terminadas: 0, fallidas: 0, canceladas: 0 };
  for (const c of corridas) {
    if (c.estado === 'en_curso') r.enCurso++;
    else if (c.estado === 'en_cola') r.enCola++;
    else if (c.estado === 'esperando_aprobacion') r.esperan++;
    else if ((c.fin ?? c.inicio) >= semana) {
      if (c.estado === 'terminada') r.terminadas++;
      else if (c.estado === 'fallida') r.fallidas++;
      else r.canceladas++;
    }
  }
  return r;
}

const ORDEN: CarrilId[] = ['nueva_funcion', 'ajuste', 'correccion', 'investigar', 'campana'];

/** Lo que gastan las corridas terminadas de cada carril: cuántas, el total y el promedio. */
export function tokensPorCarril(corridas: Corrida[]) {
  const por = new Map<CarrilId, { corridas: number; tokens: number }>();
  for (const c of corridas) {
    if (c.estado !== 'terminada') continue;
    const x = por.get(c.carrilId) ?? { corridas: 0, tokens: 0 };
    por.set(c.carrilId, { corridas: x.corridas + 1, tokens: x.tokens + c.tokens });
  }
  return ORDEN.filter((id) => por.has(id)).map((carrilId) => {
    const x = por.get(carrilId)!;
    return { carrilId, ...x, promedio: Math.round(x.tokens / x.corridas) };
  });
}

export type NivelUso = 'bien' | 'aviso' | 'tope';
export const nivelUso = (porcentaje: number, aviso: number, pausa: number): NivelUso =>
  porcentaje >= pausa ? 'tope' : porcentaje >= aviso ? 'aviso' : 'bien';
