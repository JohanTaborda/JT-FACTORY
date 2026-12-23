// El mensaje de un paso de carril: lo que el agente necesita saber de la corrida, en etiquetas XML
// (el brief, las respuestas de Johan, la spec, los aportes de los pasos anteriores, lo pendiente y
// lo propio del paso, como el diff o la salida de la suite).
import type { Corrida, PasoCarril, Peticion } from '@jt/shared';
import { accionDePaso, numeroDeCorrida } from '@jt/shared';
import { seccionAdjuntos } from './adjuntos';

export interface DatosMensajePaso {
  peticion: Peticion;
  corrida: Corrida;
  paso: PasoCarril;
  /** Nombre visible por id de personaje. */
  nombres: Record<string, string>;
  /** Secciones propias del paso, en orden: etiqueta → contenido. */
  extra?: Record<string, string>;
  /** Dónde quedaron los adjuntos de Johan en la copia; null si no se pudieron copiar. */
  carpetaAdjuntos?: string | null;
}

const seccion = (etiqueta: string, contenido: string) => `<${etiqueta}>\n${contenido.trim()}\n</${etiqueta}>`;

export function mensajeDePaso({ peticion: p, corrida: c, paso, nombres, extra = {}, carpetaAdjuntos = null }: DatosMensajePaso): string {
  const partes: string[] = [];
  partes.push(`Corrida #${numeroDeCorrida(c.id)}${c.repo ? ` en ${c.repo}` : ''}${c.rama ? `, rama ${c.rama}` : ''}. Tu paso: ${accionDePaso(paso.id)}.`);
  partes.push(seccion('peticion_de_johan', p.texto));
  if (p.archivos?.length) partes.push(seccion('adjuntos', seccionAdjuntos(p.archivos, carpetaAdjuntos)));
  if (p.brief) {
    partes.push(seccion('brief', p.brief.prompt));
    const respuestas = p.brief.preguntas.map((q, i) => (p.brief!.respuestas?.[i] ? `- ${q}\n  → ${p.brief!.respuestas[i]}` : '')).filter(Boolean);
    if (respuestas.length) partes.push(seccion('respuestas_de_johan', respuestas.join('\n')));
    if (p.brief.supuestos.length) partes.push(seccion('supuestos', p.brief.supuestos.map((s) => `- ${s}`).join('\n')));
  }
  if (c.spec) partes.push(seccion('spec', c.spec));
  const aportes = (c.registro ?? []).filter((r) => r.aporte && r.resultado === 'ok');
  if (aportes.length) partes.push(seccion('aportes', aportes.map((r) => `## ${nombres[r.agenteId] ?? r.agenteId} (${accionDePaso(r.pasoId)})\n${r.aporte}`).join('\n\n')));
  const hecho = (c.registro ?? []).filter((r) => r.resultado === 'ok');
  if (hecho.length) partes.push(seccion('pasos_anteriores', hecho.map((r) => `- ${nombres[r.agenteId] ?? r.agenteId}: ${r.resumen}`).join('\n')));
  if (c.pendiente) partes.push(seccion('pendiente', c.pendiente));
  // Un reintento del mismo paso: el agente ve por qué falló el intento anterior, para no repetirlo.
  const ultimo = c.registro?.at(-1);
  if (ultimo?.pasoId === paso.id && ultimo.resultado === 'fallo' && ultimo.resumen) partes.push(seccion('intento_anterior', `Tu intento anterior en este paso falló: ${ultimo.resumen}`));
  for (const [etiqueta, contenido] of Object.entries(extra)) if (contenido.trim()) partes.push(seccion(etiqueta, contenido));
  return partes.join('\n\n');
}
