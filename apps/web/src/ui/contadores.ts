// Texto de los contadores de la barra superior (sin el reloj, que es la hora del navegador). Sin datos
// del servidor (todavía no llegan o se borraron sin conexión) o con una fuente que se conecta en una
// fase posterior, el contador muestra «—»: nunca un valor inventado, ni siquiera 0.
import type { FuentesPendientes, Metricas } from '@jt/shared';
import type { Contador } from '@/store/ui';

export interface TextoContador { valor: string; extra?: string }

const SIN_VALOR: TextoContador = { valor: '—' };

export function textoContadores(s: { cargado: boolean; metricas: Metricas; pendientes: FuentesPendientes }): Record<Exclude<Contador, 'fecha'>, TextoContador> {
  const m = s.metricas;
  const texto: Record<Exclude<Contador, 'fecha'>, TextoContador> = {
    curso: { valor: String(m.corridasEnCurso), extra: `· ${m.corridasEnCola} en cola` },
    prs: m.prsPorRevisar ? { valor: String(m.prsPorRevisar), extra: `· ${m.prMasAntiguoDias} d` } : { valor: '0' },
    entregado: { valor: String(m.entregadoSemana) },
    errores: { valor: String(m.erroresProduccion), extra: `· ${m.usuariosAfectados24h} usuarios` },
    hallazgos: m.hallazgosCriticos ? { valor: String(m.hallazgosAbiertos), extra: `· ${m.hallazgosCriticos} crít.` } : { valor: String(m.hallazgosAbiertos) },
    uso: { valor: `${m.usoPlanSemana}%` },
    esperan: { valor: String(m.esperanAJohan) },
  };
  for (const id of Object.keys(texto) as (keyof typeof texto)[]) {
    if (!s.cargado || s.pendientes[id]) texto[id] = SIN_VALOR;
  }
  return texto;
}
