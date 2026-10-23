// Opinión formal desde una tarjeta de la bandeja (sección "Opinión formal"): Johan no escribe la
// idea; la idea es la tarjeta misma con su contexto. Una tarjeta de junta lleva sus propuestas,
// supuestos, preguntas pendientes y el resumen de la junta; un PR, su estado; una alerta o un
// hallazgo, su contenido. El matiz que Johan agregue va aparte, al final.
import type { Decision, Junta, PullRequest } from '@jt/shared';
import { horasEntre } from '@jt/shared';

const CI: Record<PullRequest['ci'], string> = { verde: 'en verde', rojo: 'en rojo', pendiente: 'corriendo', sin_ci: 'no configurado' };
const lista = (xs: string[]) => `${xs.join('; ')}.`;

export function ideaDeTarjeta(
  d: Decision,
  { junta, pr, nombreDe, ahora, matiz }: { junta?: Junta | null; pr?: PullRequest; nombreDe: (id: string) => string; ahora?: string; matiz?: string },
): string {
  const lineas = [`Tarjeta de la bandeja (${d.tipo}): ${d.titulo}`, d.contexto];

  const pendientes = (d.items ?? []).filter((i) => i.estado === 'pendiente');
  if (pendientes.length) {
    lineas.push('Propuestas:', ...pendientes.map((i) => {
      const detalle = [i.autores.map(nombreDe).join(', '), ...i.matices.map((m) => `${nombreDe(m.personajeId)}: ${m.matiz}`)].join('; ');
      return `- ${i.texto} (${detalle})`;
    }));
  }
  if (d.supuestos?.length) lineas.push('Supuestos usados:', ...d.supuestos.map((s) => `- ${nombreDe(s.autorId)}: ${s.texto}`));
  if (d.preguntas?.length) {
    lineas.push('Preguntas pendientes de Johan:', ...d.preguntas.map((q) => `- ${(q.autores ?? [q.autorId]).map(nombreDe).join(', ')}: ${q.texto}`));
  }
  const r = junta?.resumen;
  if (r) {
    lineas.push('Resumen de la junta:');
    if (r.acuerdos.length) lineas.push(`Acuerdos: ${lista(r.acuerdos)}`);
    if (r.pendientes.length) lineas.push(`Pendientes: ${lista(r.pendientes)}`);
    if (r.aportes.length) lineas.push('Aportes por área:', ...r.aportes.map((a) => `- ${a.areaId}: ${a.aporte}`));
  }

  if (d.propuesta) lineas.push(`Propuesta de ${nombreDe(d.propuesta.autorId)}: ${d.propuesta.texto}`);
  if (pr) {
    const dias = ahora ? Math.max(0, Math.floor(horasEntre(pr.abierto, ahora) / 24)) : null;
    lineas.push(`PR #${pr.numero} en ${pr.repo} («${pr.titulo}»), rama ${pr.rama}: ${pr.estado}, CI ${CI[pr.ci]}`
      + `${dias !== null ? `, abierto hace ${dias} ${dias === 1 ? 'día' : 'días'}` : ''}.`);
  }
  if (d.enlaces?.length) lineas.push('Enlaces:', ...d.enlaces.map((e) => `- ${e.texto}: ${e.url}`));
  if (matiz?.trim()) lineas.push(`<matiz_de_johan>\n${matiz.trim()}\n</matiz_de_johan>`);
  return lineas.filter(Boolean).join('\n');
}
