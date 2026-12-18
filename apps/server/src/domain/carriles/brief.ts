// El brief de Juan (sección "El brief de Juan"): el prompt de un paso de carril, el pedido que
// recibe Juan y cómo su respuesta se convierte en el Brief de la petición. La ruta que propone Juan
// se valida contra el catálogo del carril (ruta.ts); sin pasosOpcionales, es la ruta base.
import type { AreaId, Brief, BriefIA, Carril, CarrilId, Peticion } from '@jt/shared';
import { accionDePaso, AREA_CARRIL, esPasoBase, rutaBaseDe } from '@jt/shared';
import { rutaPropuesta } from './ruta';

/** El bloque <trabajo> de un perfil: en un paso, cada personaje solo hace bien su trabajo. */
export function perfilDeTrabajo(perfil: string): string {
  const m = perfil.match(/<trabajo>[\s\S]*?<\/trabajo>/);
  return m ? m[0] : perfil.trim();
}

/** Prompt de sistema de un paso: prompt base de trabajo + <trabajo> + instrucciones del paso. */
export function sistemaDePaso({ base, nombre, cargo, trabajo, instrucciones }: { base: string; nombre: string; cargo: string; trabajo: string; instrucciones: string }) {
  return [base.replaceAll('{{nombre}}', nombre).replaceAll('{{cargo}}', cargo).trim(), trabajo.trim(), instrucciones.trim()].join('\n\n');
}

const capitalizar = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** La ruta base de un carril en palabras: "Juan arma el brief → Tiffanni escribe la spec → …". */
const rutaEnPalabras = (c: Carril, nombres: Record<string, string>) =>
  rutaBaseDe(c).map((p) => `${nombres[p.agenteId] ?? capitalizar(p.agenteId)} ${accionDePaso(p.id)}`).join(' → ');

/** El catálogo de pasos opcionales de los carriles que los usan, para que Juan arme la ruta. */
function catalogo(carriles: Carril[], nombres: Record<string, string>): string {
  const lineas = carriles.filter((c) => c.pasosOpcionales).flatMap((c) => {
    const pasos = c.pasos.filter((p) => !p.obligatorio && p.activo !== false);
    if (!pasos.length) return [];
    return [`${c.nombre} (${c.id}), máximo ${c.maxOpcionales} consultivos:`, ...pasos.map((p) => {
      const tipo = esPasoBase(p) ? 'ya está en la ruta base; se puede quitar' : p.clase === 'consultivo' ? 'consultivo' : 'técnico';
      return `- ${p.id} (${tipo}, ${nombres[p.agenteId] ?? capitalizar(p.agenteId)} ${accionDePaso(p.id)}): ${(p.cuando ?? '').replace(/\s*\((técnico|consultivo)\)\s*$/, '')}`;
    })];
  });
  if (!lineas.length) return 'Todavía no están activos: la ruta es la ruta base del carril que elijas, sin pasos agregados ni quitados.';
  return [
    'Suma un paso solo si su regla se cumple en esta petición y di por qué en "motivo". Los técnicos entran siempre que se cumpla su regla; los consultivos, como máximo los que dice el carril. Quita solo lo que dice "se puede quitar". Los pasos obligatorios no se tocan: no los quites ni los reordenes. Si el diseño de datos toca reglas de Firebase, dilo en su motivo.',
    ...lineas,
  ].join('\n');
}

export interface DatosPedidoBrief {
  peticion: Peticion;
  carriles: Carril[];
  /** El repositorio elegido; `clonado` si Juan puede leerlo en su carpeta de trabajo. */
  repositorio?: { nombre: string; clonado: boolean };
  /** Memorias de Juan, una por línea. */
  memorias: string[];
  /** Nombre de cada personaje por id (Juan, Tiffanni…). */
  nombres?: Record<string, string>;
  /** La sección <adjuntos> ya armada (seccionAdjuntos); sin adjuntos, se omite. */
  adjuntos?: string;
}

/** El mensaje de trabajo de Juan: la <entrada> del prompt del documento, con los datos reales. */
export function pedidoBrief({ peticion: p, carriles, repositorio, memorias, nombres = {}, adjuntos }: DatosPedidoBrief): string {
  const carril = carriles.find((c) => c.id === p.carrilId);
  const repo = repositorio
    ? `${repositorio.nombre}. ${repositorio.clonado
      ? 'Está clonado en tu carpeta de trabajo: léelo con Read, Grep y Glob para entender el contexto antes de escribir.'
      : 'No se pudo clonar: trabaja solo con la petición y decláralo en los supuestos.'}`
    : 'Sin repositorio: es algo nuevo o no depende de código existente.';
  return [
    '<entrada>',
    `<peticion id="${p.id}">\n${p.texto}\n</peticion>`,
    `<modo>${p.modo === 'ajuste' ? 'Ajustar una aplicación existente' : 'Crear algo nuevo'}</modo>`,
    ...(p.carrilElegido && carril ? [`<carril_elegido>Johan eligió el carril ${carril.nombre} (${carril.id}): úsalo.</carril_elegido>`] : []),
    adjuntos ? `<adjuntos>\n${adjuntos}\n</adjuntos>` : '<adjuntos>Sin adjuntos.</adjuntos>',
    `<repositorio>${repo}</repositorio>`,
    `<carriles>\n${carriles.map((c) => `- ${c.nombre} (${c.id}): ${rutaEnPalabras(c, nombres)}`).join('\n')}\n</carriles>`,
    `<pasos_opcionales>\n${catalogo(carriles, nombres)}\n</pasos_opcionales>`,
    `<memorias>\n${memorias.length ? memorias.map((m) => `- ${m}`).join('\n') : 'Sin memorias relevantes.'}\n</memorias>`,
    '</entrada>',
    '',
    `El brief lleva id="${p.id}". Responde solo con el JSON que pide <salida>.`,
  ].join('\n');
}

/**
 * Convierte la respuesta de Juan en el Brief de la petición. Si Johan eligió el carril, se respeta.
 * El área es la que dijo Juan si trabaja en esa ruta; si no, la que recibe el brief en ese carril.
 */
export function briefDeJuan(r: BriefIA, { peticion: p, carriles }: { peticion: Peticion; carriles: Carril[] }): Brief {
  const carrilId: CarrilId = p.carrilElegido || !carriles.some((c) => c.id === r.carrilId) ? p.carrilId : r.carrilId;
  const carril = carriles.find((c) => c.id === carrilId)!;
  const { ruta: rutaFinal, avisos } = rutaPropuesta(carril, carrilId === r.carrilId ? r.ruta : []);
  const ruta = rutaBaseDe(carril);
  const areas = new Set<AreaId>(ruta.filter((x) => x.areaId !== 'gerencia').map((x) => x.areaId));
  const areaId = areas.has(r.areaId) ? r.areaId : AREA_CARRIL[carrilId];
  return {
    carrilId,
    areaId,
    motivo: r.motivo,
    prompt: r.prompt,
    ruta: rutaFinal,
    ...(avisos.length ? { avisosRuta: avisos } : {}),
    supuestos: r.supuestos,
    preguntas: r.preguntas,
    estado: r.preguntas.length ? 'esperando_respuestas' : p.revisar ? 'en_revision' : 'enviado',
    version: 1,
  };
}
