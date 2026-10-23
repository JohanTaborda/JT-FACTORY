// Aclaraciones entre áreas (sección "Aclaraciones entre áreas"): después de que todos responden a
// Johan, cada participante revisa lo que dijeron los demás. Solo pasa una pregunta que cita algo
// concreto del otro y tiene impacto alto en el proyecto; máximo unas pocas por ronda, una por
// participante. Lo esperado casi siempre es que nadie pregunte nada.
import type { Mensaje, RevisionAclaracion } from '@jt/shared';
import type { ParticipanteJunta } from './juntas';

/** Desde este impacto (1 a 5) una pregunta es crítica para el proyecto. */
export const IMPACTO_ALTO = 4;
/** Una cita más corta no es "algo concreto". */
const CITA_MINIMA = 12;

export interface Aclaracion {
  autorId: string;
  paraId: string;
  pregunta: string;
  cita: string;
  impacto: number;
  motivo: string;
}

/** Para comparar la cita con lo dicho: sin mayúsculas, tildes, comillas ni puntuación. */
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[«»"“”'‘’.,;:¡!¿?()…\-–—]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Las preguntas que pasan, de la de mayor impacto a la de menor (a igual impacto, en el orden de la
 * junta): con cita de lo que dijo en esta ronda el participante a quien pregunta, impacto alto,
 * una por participante y hasta `max`.
 */
export function filtrarAclaraciones(
  propuestas: { autorId: string; revision: RevisionAclaracion | null }[],
  respuestas: Mensaje[],
  participantes: string[],
  max: number,
): Aclaracion[] {
  const dicho = (id: string) => normalizar(respuestas.filter((m) => m.autorId === id).map((m) => m.texto).join(' '));
  const validas = new Map<string, Aclaracion>();
  for (const { autorId, revision: r } of propuestas) {
    if (validas.has(autorId) || !r?.pregunta || !r.para || !r.cita || !r.impacto) continue;
    if (r.impacto < IMPACTO_ALTO || r.para === autorId || !participantes.includes(r.para)) continue;
    const cita = normalizar(r.cita);
    if (cita.length < CITA_MINIMA || !dicho(r.para).includes(cita)) continue;
    validas.set(autorId, { autorId, paraId: r.para, pregunta: r.pregunta, cita: r.cita, impacto: r.impacto, motivo: r.motivo ?? '' });
  }
  const orden = (id: string) => participantes.indexOf(id);
  return [...validas.values()]
    .sort((a, b) => b.impacto - a.impacto || orden(a.autorId) - orden(b.autorId))
    .slice(0, Math.max(0, max));
}

/** El pedido de la revisión para un participante: la regla, los ejemplos y lo que dijeron los demás. */
export function pedidoRevision(x: ParticipanteJunta, tema: string | undefined, respuestas: Mensaje[], participantes: ParticipanteJunta[]): string {
  const otros = respuestas
    .filter((m) => m.autorId !== x.id)
    .map((m) => {
      const p = participantes.find((y) => y.id === m.autorId);
      return p ? `${p.nombre} (${p.id}, área ${p.areaId}): ${m.texto}` : null;
    })
    .filter(Boolean);
  return [
    `<junta>\nTema: ${tema ?? 'sin tema definido'}.\n</junta>`,
    `<respuestas_de_los_demas>\n${otros.join('\n')}\n</respuestas_de_los_demas>`,
    `<regla>
Revisa las respuestas de los demás desde tu área. Solo puedes hacer UNA pregunta, y solo si es crítica para el trabajo de tu área en este proyecto:
- Tiene que citar, palabra por palabra, algo concreto que dijo otro participante.
- Tiene que afectar el alcance, el costo, el plazo, el riesgo o la forma de implementar del proyecto (impacto 4 o 5, de 1 a 5).
- Nada de preguntas de conocimiento general del otro oficio ni de curiosidad.
Lo normal es no preguntar nada: si no hay algo crítico, devuelve pregunta nula.
Ejemplo válido: Asley (Desarrollo) a Carolina, que dijo «el diseño usa animaciones 3D en cada tarjeta»: "¿Las animaciones 3D son obligatorias en móvil? Cambian el plazo de Desarrollo en una semana." (impacto 5, motivo: plazo).
Ejemplo descartado: Asley a Carolina: "¿Qué es la colorimetría?". Es conocimiento general del oficio de diseño y no cambia el proyecto: pregunta nula.
</regla>`,
    'Responde solo con un objeto JSON corto, sin texto antes ni después: '
      + '{"pregunta": "…" o null, "para": "id de a quién le preguntas" o null, "cita": "lo que dijo, palabra por palabra" o null, '
      + '"impacto": 1 a 5 o null, "motivo": "alcance, costo, plazo, riesgo o implementación" o null}. '
      + 'Sin pregunta: {"pregunta": null, "para": null, "cita": null, "impacto": null, "motivo": null}.',
  ].join('\n');
}
