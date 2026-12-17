// La ruta de una corrida (sección "Pasos obligatorios y opcionales"): Juan propone sumar o quitar
// pasos del catálogo y Johan puede ajustarla antes de enviar el brief. La fábrica la valida aquí:
// los obligatorios nunca se quitan ni se reordenan, solo entran pasos activos del catálogo del
// carril (en su lugar), máximo maxOpcionales consultivos y, si el diseño de datos toca reglas de
// Firebase, la revisión de seguridad entra siempre. Lo inválido no detiene la corrida: se avisa.
import type { Brief, Carril, PasoCarril } from '@jt/shared';
import { esPasoBase } from '@jt/shared';

export type PasoRuta = Brief['ruta'][number];

/** Un paso que la ruta base trae pero el catálogo permite quitar ("Se quita si…"). */
const quitable = (p: PasoCarril) => !p.obligatorio && esPasoBase(p);
/** Un paso que Juan o Johan pueden sumar: opcional, activo y fuera de la ruta base. */
const sumable = (p: PasoCarril) => !p.obligatorio && p.activo !== false && !esPasoBase(p);
const FIREBASE = /firebase|firestore|reglas de seguridad|security rules/i;

/** Los pasos que Johan puede marcar o desmarcar en el brief (vacío si el carril no los usa). */
export const opcionalesDe = (carril: Carril): PasoCarril[] =>
  carril.pasosOpcionales ? carril.pasos.filter((p) => p.activo !== false && !p.obligatorio) : [];

interface Eleccion { incluir: Map<string, string | undefined>; quitar: Map<string, string | undefined> }

/** Arma la ruta en el orden del catálogo con lo elegido, aplicando las reglas. */
function armar(carril: Carril, e: Eleccion, avisos: string[]): { ruta: PasoRuta[]; avisos: string[] } {
  const ruta: PasoRuta[] = [];
  let consultivos = 0;
  for (const p of carril.pasos) {
    if (p.activo === false) continue;
    if (p.obligatorio) { ruta.push({ pasoId: p.id, origen: 'base' }); continue; }
    if (quitable(p)) {
      ruta.push(e.quitar.has(p.id) ? { pasoId: p.id, origen: 'quitado', ...motivo(e.quitar.get(p.id)) } : { pasoId: p.id, origen: 'base' });
      continue;
    }
    if (!e.incluir.has(p.id)) continue;
    if (p.clase === 'consultivo') {
      if (consultivos >= carril.maxOpcionales) {
        avisos.push(`El paso ${p.id} no entra: ya hay ${carril.maxOpcionales} pasos consultivos, el máximo de este carril.`);
        continue;
      }
      consultivos++;
    }
    ruta.push({ pasoId: p.id, origen: 'agregado', ...motivo(e.incluir.get(p.id)) });
  }
  // Una regla de Firebase mal escrita deja todos los datos expuestos: entra la revisión de seguridad.
  const datos = ruta.find((x) => x.origen === 'agregado' && /-datos$/.test(x.pasoId) && FIREBASE.test(x.motivo ?? ''));
  const seguridad = carril.pasos.find((p) => /-seguridad$/.test(p.id) && sumable(p));
  if (datos && seguridad && !ruta.some((x) => x.pasoId === seguridad.id)) {
    const motivoSeg = { pasoId: seguridad.id, origen: 'agregado' as const, motivo: 'Entra siempre: el diseño de datos toca reglas de Firebase.' };
    const orden = carril.pasos.map((p) => p.id);
    ruta.splice(ruta.findIndex((x) => orden.indexOf(x.pasoId) > orden.indexOf(seguridad.id)), 0, motivoSeg);
  }
  return { ruta, avisos };
}

const motivo = (m: string | undefined) => (m?.trim() ? { motivo: m.trim() } : {});

/** La ruta que propuso Juan, validada. Lo que no cumple se descarta con un aviso. */
export function rutaPropuesta(carril: Carril, propuesta: { pasoId: string; origen: PasoRuta['origen']; motivo?: string | null }[]) {
  const avisos: string[] = [];
  const base = () => armar(carril, { incluir: new Map(), quitar: new Map() }, avisos);
  if (!carril.pasosOpcionales) {
    if (propuesta.some((x) => x.origen !== 'base')) avisos.push(`Los pasos opcionales de ${carril.nombre} están apagados: la ruta es la ruta base.`);
    return base();
  }
  const e: Eleccion = { incluir: new Map(), quitar: new Map() };
  for (const x of propuesta) {
    const p = carril.pasos.find((q) => q.id === x.pasoId);
    if (!p) { avisos.push(`El paso ${x.pasoId} no está en el catálogo de ${carril.nombre}.`); continue; }
    if (p.activo === false) { avisos.push(`El paso ${p.id} está en pausa: no entra.`); continue; }
    if (x.origen === 'quitado') {
      if (p.obligatorio) avisos.push(`El paso ${p.id} es obligatorio: no se puede quitar.`);
      else if (quitable(p)) e.quitar.set(p.id, x.motivo ?? undefined);
    } else if (sumable(p)) e.incluir.set(p.id, x.motivo ?? undefined);
  }
  return armar(carril, e, avisos);
}

/**
 * Johan marca qué pasos opcionales quiere (los demás quedan fuera). Conserva el motivo de Juan en
 * lo que ya estaba y aplica las mismas reglas.
 */
export function rutaElegida(carril: Carril, actual: PasoRuta[], marcados: string[]) {
  const avisos: string[] = [];
  const de = (id: string) => actual.find((x) => x.pasoId === id);
  const e: Eleccion = { incluir: new Map(), quitar: new Map() };
  for (const p of opcionalesDe(carril)) {
    const previo = de(p.id);
    const marcado = marcados.includes(p.id);
    if (quitable(p)) {
      if (!marcado) e.quitar.set(p.id, previo?.origen === 'quitado' ? previo.motivo : 'Lo quitó Johan.');
    } else if (marcado) {
      e.incluir.set(p.id, previo && previo.origen !== 'quitado' ? previo.motivo : 'Lo sumó Johan.');
    }
  }
  return armar(carril, e, avisos);
}
