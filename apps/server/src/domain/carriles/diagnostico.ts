// Diagnóstico de Calidad: cuando una corrida se traba (un paso agota sus intentos o la corrida va y
// vuelve demasiadas veces), Brayan revisa dónde está el error y la manda al área responsable, sin
// preguntar a Johan. Solo llegan a Johan los fallos del entorno, que ningún agente puede arreglar.
import type { Corrida, PasoCarril } from '@jt/shared';
import { pasoOmitido, tipoDePaso, type TipoPaso } from './pasos';

/** Diagnósticos automáticos por corrida; el atasco siguiente ya pregunta a Johan. */
export const MAX_DIAGNOSTICOS = 3;

/** Docker, GitHub, tokens o red: problemas que ningún agente puede arreglar. */
const ENTORNO = [
  /docker/i,
  /falta [A-Z_]{3,} en el \.env/i,
  /\b(ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN)\b/,
  /github respondió (401|403)/i,
  /bad credentials/i,
];

export const esFalloDeEntorno = (motivo: string) => ENTORNO.some((r) => r.test(motivo));

/** Si la corrida trabada pasa por Calidad antes de preguntar a Johan. */
export const tocaDiagnostico = (c: Pick<Corrida, 'diagnosticos'>, motivo: string) =>
  (c.diagnosticos ?? 0) < MAX_DIAGNOSTICOS && !esFalloDeEntorno(motivo);

/** Pasos a los que Brayan nunca manda la corrida: el brief y lo que decide Johan. */
const FUERA: TipoPaso[] = ['brief', 'aprobacion', 'fusion'];

/** Los pasos que ya trabajaron en esta corrida, hasta el atascado (el responsable está entre ellos). */
export function destinosDiagnostico(c: Pick<Corrida, 'pasoActual' | 'registro' | 'especialistas'>, ruta: PasoCarril[]): PasoCarril[] {
  const trabajados = new Set((c.registro ?? []).filter((r) => r.resultado !== 'omitido').map((r) => r.pasoId));
  return ruta.filter((p, i) => i <= c.pasoActual && !FUERA.includes(tipoDePaso(p)) && !pasoOmitido(c, p) && (trabajados.has(p.id) || i === c.pasoActual));
}

/** La corrida empieza de nuevo en un paso, con lo que debe resolver y los contadores en cero. */
const reanudar = (c: Corrida, pasoActual: number, pendiente: string): Corrida => ({
  ...c, pasoActual, pendiente, intentosPaso: 0, vueltas: 0, error: undefined, estado: 'en_cola', diagnostico: undefined, diagnosticos: (c.diagnosticos ?? 0) + 1,
});

/** Manda la corrida al paso responsable con las instrucciones de Brayan; null si ese paso no es un destino. */
export function aplicarDiagnostico(c: Corrida, ruta: PasoCarril[], pasoId: string, instrucciones: string): Corrida | null {
  if (!destinosDiagnostico(c, ruta).some((p) => p.id === pasoId)) return null;
  return reanudar(c, ruta.findIndex((p) => p.id === pasoId), instrucciones);
}

/** Brayan corrigió las pruebas protegidas: sigue Desarrollo (la última implementación antes del atasco). */
export function volverConPruebasCorregidas(c: Corrida, ruta: PasoCarril[], resumen: string): Corrida {
  let impl = c.pasoActual;
  for (let i = c.pasoActual; i >= 0; i--) if (tipoDePaso(ruta[i]!) === 'impl' && !pasoOmitido(c, ruta[i])) { impl = i; break; }
  return reanudar(c, impl, `Brayan corrigió las pruebas: ${resumen} Revisa que tu código siga pasando toda la suite; si ya cumple, no hace falta cambiarlo.`);
}

/** Qué hizo cada paso, del más viejo al más reciente, para que Brayan vea dónde se torció. */
export function historialDiagnostico(c: Pick<Corrida, 'registro'>, nombre: (id: string) => string): string {
  return (c.registro ?? []).slice(-20).map((r) => `- ${r.pasoId} (${nombre(r.agenteId)}): ${r.resultado}. ${r.resumen.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
}
