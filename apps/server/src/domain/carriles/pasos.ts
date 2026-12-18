// Los pasos de una corrida (sección "Carriles y agentes"): su ruta, qué tipo de trabajo es cada
// paso, quién lo hace, la rama de la corrida y a dónde va después de cada resultado. No ejecuta nada.
import type { Brief, Carril, Corrida, PasoCarril } from '@jt/shared';
import { numeroDeCorrida, rutaBaseDe } from '@jt/shared';
import { resumenCorto } from './nombres';

export type TipoPaso = 'brief' | 'spec' | 'diseno' | 'aprobacion' | 'pruebas' | 'plan' | 'impl' | 'revision' | 'suite' | 'seguridad' | 'pr' | 'fusion' | 'aporte';

/**
 * La ruta de la corrida: la del brief (sin lo quitado) o, sin brief, la ruta base del carril. Los
 * pasos en pausa (activo: false, como los de RevOps y Administración) nunca entran.
 */
export function rutaDeCorrida(carril: Carril, brief?: Pick<Brief, 'ruta'>): PasoCarril[] {
  if (!brief?.ruta?.length) return rutaBaseDe(carril);
  return brief.ruta
    .filter((r) => r.origen !== 'quitado')
    .map((r) => carril.pasos.find((p) => p.id === r.pasoId))
    .filter((p): p is PasoCarril => !!p && p.activo !== false);
}

const TIPOS: Record<string, TipoPaso> = {
  brief: 'brief', spec: 'spec', hallazgo: 'spec', diseno: 'diseno', 'aprob-spec': 'aprobacion', aprob: 'aprobacion', pruebas: 'pruebas', prueba: 'pruebas', plan: 'plan',
  impl: 'impl', datos: 'impl', backend: 'impl', frontend: 'impl', fix: 'impl',
  revision: 'revision', suite: 'suite', seguridad: 'seguridad', pr: 'pr', fusion: 'fusion',
};

/** Qué tipo de trabajo es el paso, por su sufijo (aj-spec → spec). Lo demás es un aporte. */
export const tipoDePaso = (paso: Pick<PasoCarril, 'id'>): TipoPaso => TIPOS[paso.id.split('-').slice(1).join('-')] ?? 'aporte';

/** Pasos de implementación sin especialista fijo (Ajuste y Corrección): los hace quien elige la spec. */
const esImplGenerica = (paso: Pick<PasoCarril, 'id'>) => /-(impl|fix)$/.test(paso.id);

/** Quién hace el paso: en Ajuste y Corrección, el especialista que eligió la spec; en Nueva función, el del paso. */
export const agenteDelPaso = (paso: PasoCarril, corrida: Pick<Corrida, 'especialista'>) =>
  esImplGenerica(paso) && corrida.especialista ? corrida.especialista : paso.agenteId;

/** Un paso de Desarrollo que el plan de Asley no necesita (su especialista no está en el plan). */
export const pasoOmitido = (c: Pick<Corrida, 'especialistas'>, paso: PasoCarril | undefined) =>
  !!paso && !!c.especialistas && tipoDePaso(paso) === 'impl' && !esImplGenerica(paso) && !c.especialistas.includes(paso.agenteId);

/** La implementación en el índice i es la última que trabaja (debe dejar toda la suite en verde). */
export function esUltimaImplementacion(c: Pick<Corrida, 'especialistas'>, ruta: PasoCarril[], i: number): boolean {
  for (let j = i + 1; j < ruta.length; j++) if (tipoDePaso(ruta[j]) === 'impl' && !pasoOmitido(c, ruta[j])) return false;
  return true;
}

/** La rama de la corrida (Gitflow): feature/corrida-7-resumen, o bugfix/… en Corrección. */
export const nombreRama = (corrida: Pick<Corrida, 'id' | 'carrilId'>, texto: string) =>
  `${corrida.carrilId === 'correccion' ? 'bugfix' : 'feature'}/corrida-${numeroDeCorrida(corrida.id)}-${resumenCorto(texto)}`;

/** La corrida de una rama de PR (feature/corrida-7-… → c-7), o null si no es de una corrida. */
export function corridaDeRama(rama: string): string | null {
  const m = /^(?:feature|bugfix)\/corrida-(\d+)(?:-|$)/.exec(rama);
  return m ? `c-${m[1]}` : null;
}

export type ResultadoPaso =
  | { tipo: 'ok' }
  /** La revisión pidió cambios o la suite quedó en rojo: vuelve a la implementación. */
  | { tipo: 'volver'; motivo: string }
  /** El paso no se pudo terminar (error de Claude, Docker, git…): se reintenta. */
  | { tipo: 'fallo'; error: string };

export interface ReglasTransicion {
  /** Intentos de un mismo paso antes de pedir una decisión (data/alertas.json). */
  reintentosMax: number;
  /** Vueltas a Desarrollo permitidas (2); la siguiente pide una decisión. */
  maxVueltas: number;
}

/**
 * A dónde va la corrida después de un paso. Ok: al siguiente (espera a Johan si ese paso requiere
 * su aprobación). Volver: a la última implementación antes del paso, hasta maxVueltas. Fallo: el
 * mismo paso, hasta reintentosMax. Al agotar vueltas o intentos, la corrida espera una decisión.
 */
export function transicion(c: Corrida, ruta: PasoCarril[], r: ResultadoPaso, reglas: ReglasTransicion): Corrida {
  if (r.tipo === 'ok') {
    const pasoActual = c.pasoActual + 1;
    const siguiente = ruta[pasoActual];
    return { ...c, pasoActual, intentosPaso: 0, error: undefined, pendiente: undefined, estado: siguiente?.requiereAprobacion ? 'esperando_aprobacion' : 'en_cola' };
  }
  if (r.tipo === 'volver') {
    const vueltas = (c.vueltas ?? 0) + 1;
    if (vueltas > reglas.maxVueltas) return { ...c, vueltas, estado: 'esperando_aprobacion', error: r.motivo };
    let impl = -1;
    for (let i = c.pasoActual - 1; i >= 0; i--) if (tipoDePaso(ruta[i]) === 'impl' && !pasoOmitido(c, ruta[i])) { impl = i; break; }
    if (impl < 0) return { ...c, vueltas, estado: 'esperando_aprobacion', error: r.motivo };
    return { ...c, pasoActual: impl, vueltas, pendiente: r.motivo, intentosPaso: 0, error: undefined, estado: 'en_cola' };
  }
  const intentosPaso = c.intentosPaso + 1;
  return { ...c, intentosPaso, error: r.error, estado: intentosPaso >= reglas.reintentosMax ? 'esperando_aprobacion' : 'en_cola' };
}
