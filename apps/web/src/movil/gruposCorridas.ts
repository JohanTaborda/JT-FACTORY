// Corridas en el celular: en qué grupo va cada una y en qué paso va, con quién trabaja.
import type { Corrida, Peticion } from '@jt/shared';
import { nombrePaso, pasoDe, rutaDe } from '@/carriles';

const recientePrimero = (a: Corrida, b: Corrida) => b.inicio.localeCompare(a.inicio);

/** El mismo día en la zona horaria del navegador. */
const mismoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function gruposDeCorridas(corridas: Corrida[], ahora: Date) {
  return {
    enCurso: corridas.filter((c) => c.estado === 'en_curso' || c.estado === 'esperando_aprobacion').sort(recientePrimero),
    enCola: corridas.filter((c) => c.estado === 'en_cola').sort(recientePrimero),
    terminadasHoy: corridas
      .filter((c) => (c.estado === 'terminada' || c.estado === 'fallida' || c.estado === 'cancelada') && c.fin && mismoDia(new Date(c.fin), ahora))
      .sort((a, b) => (b.fin ?? '').localeCompare(a.fin ?? '')),
  };
}

/** Paso x de y de la ruta de la corrida, su nombre y quién lo hace (id del personaje; en cola, nadie). */
export function progreso(c: Corrida, peticiones: Peticion[]) {
  const ruta = rutaDe(c, peticiones);
  const paso = pasoDe(c, peticiones);
  const trabajando = c.estado === 'en_curso' || c.estado === 'esperando_aprobacion';
  return {
    paso: Math.min(c.pasoActual + 1, ruta.length),
    total: ruta.length,
    nombre: paso ? nombrePaso(paso.id) : '—',
    quien: trabajando && paso ? (paso.id.endsWith('-impl') && c.especialista ? c.especialista : paso.agenteId) : null,
  };
}
