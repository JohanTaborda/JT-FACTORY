// El brief de Juan (sección "El brief de Juan"): el prompt de un paso de carril, el pedido que
// recibe Juan y cómo su respuesta se convierte en el Brief de la petición. Mientras los pasos
// opcionales no estén activos (final de la fase 11), la ruta es siempre la ruta base del carril.
import type { AreaId, Brief, BriefIA, Carril, CarrilId, Peticion } from '@jt/shared';
import { accionDePaso, AREA_CARRIL, rutaBaseDe } from '@jt/shared';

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

export interface DatosPedidoBrief {
  peticion: Peticion;
  carriles: Carril[];
  /** El repositorio elegido; `clonado` si Juan puede leerlo en su carpeta de trabajo. */
  repositorio?: { nombre: string; clonado: boolean };
  /** Memorias de Juan, una por línea. */
  memorias: string[];
  /** Nombre de cada personaje por id (Juan, Tiffanni…). */
  nombres?: Record<string, string>;
}

/** El mensaje de trabajo de Juan: la <entrada> del prompt del documento, con los datos reales. */
export function pedidoBrief({ peticion: p, carriles, repositorio, memorias, nombres = {} }: DatosPedidoBrief): string {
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
    '<adjuntos>Sin adjuntos.</adjuntos>',
    `<repositorio>${repo}</repositorio>`,
    `<carriles>\n${carriles.map((c) => `- ${c.nombre} (${c.id}): ${rutaEnPalabras(c, nombres)}`).join('\n')}\n</carriles>`,
    '<pasos_opcionales>Todavía no están activos: la ruta es la ruta base del carril que elijas, sin pasos agregados ni quitados.</pasos_opcionales>',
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
  const ruta = rutaBaseDe(carril);
  const areas = new Set<AreaId>(ruta.filter((x) => x.areaId !== 'gerencia').map((x) => x.areaId));
  const areaId = areas.has(r.areaId) ? r.areaId : AREA_CARRIL[carrilId];
  return {
    carrilId,
    areaId,
    motivo: r.motivo,
    prompt: r.prompt,
    ruta: ruta.map((x) => ({ pasoId: x.id, origen: 'base' })),
    supuestos: r.supuestos,
    preguntas: r.preguntas,
    estado: r.preguntas.length ? 'esperando_respuestas' : p.revisar ? 'en_revision' : 'enviado',
    version: 1,
  };
}
