// Uso del plan: el consumo propio de la fábrica (los tokens que reporta cada llamada) frente a un
// tope semanal. Claude no informa cuánto queda del plan, así que esto nunca lo pretende.
import type { ConsumoPlan, UsoIA } from '@jt/shared';
import { lunesDe } from '@jt/shared';

/** Una llamada a Claude, tal como se guarda. */
export interface RegistroConsumo {
  fecha: string;
  uso: UsoIA;
  personajeId?: string;
  modelo: string;
  entrada: number;
  salida: number;
  cacheEscritura: number;
  cacheLectura: number;
}

/** Cuentan para el tope la entrada, la salida y la escritura de caché; la lectura de caché va aparte. */
export const tokensQueCuentan = (r: Pick<RegistroConsumo, 'entrada' | 'salida' | 'cacheEscritura'>) => r.entrada + r.salida + r.cacheEscritura;

export function calcularConsumo(registros: RegistroConsumo[], ahora: string, { tope, pausa }: { tope: number; pausa: number }): ConsumoPlan {
  const semana = lunesDe(ahora);
  const consumo: ConsumoPlan = { semana, tope, usados: 0, porcentaje: 0, cacheLectura: 0, porUso: {}, porPersonaje: {}, carrilesEnPausa: false };
  for (const r of registros) {
    if (r.fecha < semana) continue;
    const t = tokensQueCuentan(r);
    consumo.usados += t;
    consumo.cacheLectura += r.cacheLectura;
    consumo.porUso[r.uso] = (consumo.porUso[r.uso] ?? 0) + t;
    const quien = r.personajeId ?? 'fabrica';
    consumo.porPersonaje[quien] = (consumo.porPersonaje[quien] ?? 0) + t;
  }
  consumo.porcentaje = tope > 0 ? Math.round((consumo.usados / tope) * 1000) / 10 : 0;
  consumo.carrilesEnPausa = consumo.porcentaje >= pausa;
  return consumo;
}
