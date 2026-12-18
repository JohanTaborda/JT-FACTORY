// Reglas de Auditoría: cuándo toca la revisión semanal de Martín, cómo no repetir un hallazgo y
// cuáles llegan a la bandeja (sección "Auditoría y Sentry"). Lógica pura, sin adaptadores.
import type { Decision, Hallazgo } from '@jt/shared';

/** Un hallazgo antes de guardarse: lo que escribió Martín, con su repositorio. */
export type HallazgoNuevo = Pick<Hallazgo, 'severidad' | 'titulo' | 'detalle' | 'repo' | 'archivo' | 'linea'>
  & { especialista: NonNullable<Hallazgo['especialista']> };

const DIA_MS = 86_400_000;
const ms = (fecha: string) => Date.parse(`${fecha.slice(0, 16)}Z`);

/** Toca revisar si nunca se revisó o si pasaron `intervaloDias` desde la última revisión completa. */
export function tocaRevision(ultima: string | null, ahora: string, intervaloDias: number): boolean {
  return ultima === null || ms(ahora) - ms(ultima) >= intervaloDias * DIA_MS;
}

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9/._ -]+/g, ' ').replace(/[.\s]+$/g, '').replace(/\s+/g, ' ').trim();

/** La huella de un hallazgo: repositorio, archivo y título, sin tildes, mayúsculas ni signos. */
export function huella(h: Pick<Hallazgo, 'repo' | 'archivo' | 'titulo'>): string {
  return [h.repo.toLowerCase(), (h.archivo ?? '').toLowerCase(), normalizar(h.titulo)].join('|');
}

/** Estados en que un hallazgo no se vuelve a reportar (uno corregido sí, si reaparece). */
const NO_REPETIR = new Set<Hallazgo['estado']>(['nuevo', 'por_confirmar', 'aprobado', 'descartado']);

/** Los nuevos sin los que ya están abiertos, aprobados o descartados, y sin duplicados entre sí. */
export function sinRepetidos(nuevos: HallazgoNuevo[], existentes: Hallazgo[]): HallazgoNuevo[] {
  const vistas = new Set(existentes.filter((h) => NO_REPETIR.has(h.estado)).map(huella));
  return nuevos.filter((h) => {
    const k = huella(h);
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

/** Solo media, alta y crítica llegan a la bandeja; los de baja quedan en la pantalla de Auditoría. */
export const llevaTarjeta = (s: Hallazgo['severidad']) => s !== 'baja';

const PRIORIDAD: Record<Hallazgo['severidad'], Decision['prioridad']> = { baja: 'baja', media: 'media', alta: 'alta', critica: 'urgente' };
const SEVERIDAD: Record<Hallazgo['severidad'], string> = { baja: 'baja', media: 'media', alta: 'alta', critica: 'crítica' };

/** La tarjeta de un hallazgo: Aprobar corrección abre una Corrección; Descartar lo cierra. */
export function decisionDeHallazgo(h: Hallazgo, id: string, ahora: string): Decision {
  const donde = h.archivo ? ` · ${h.archivo}${h.linea ? `:${h.linea}` : ''}` : '';
  const origen = h.origen === 'sentry' ? `Sentry${h.usuariosAfectados ? ` · ${h.usuariosAfectados} usuarios afectados` : ''}` : 'Revisión de Martín';
  return {
    id, tipo: 'hallazgo', areaOrigenId: 'auditoria', hallazgoId: h.id, prioridad: PRIORIDAD[h.severidad], estado: 'pendiente', creada: ahora,
    titulo: `Hallazgo ${SEVERIDAD[h.severidad]}: ${h.titulo}`,
    contexto: `${origen} · ${h.repo}${donde}`,
    opciones: [
      { id: 'corregir', texto: 'Aprobar corrección', accion: 'abrir_correccion' },
      { id: 'descartar', texto: 'Descartar', accion: 'descartar_hallazgo' },
    ],
  };
}

/** Abiertos: los nuevos (esperan a Johan) y los aprobados (su Corrección está en marcha). */
export const abiertos = (hs: Hallazgo[]) => hs.filter((h) => h.estado === 'nuevo' || h.estado === 'por_confirmar' || h.estado === 'aprobado');
export const criticos = (hs: Hallazgo[]) => abiertos(hs).filter((h) => h.severidad === 'critica');

/** El resultado de npm audit en líneas cortas (paquete, severidad, por qué y si tiene arreglo). */
export function resumenAudit(salida: string): string {
  let v: { vulnerabilities?: Record<string, { severity?: string; via?: unknown[]; fixAvailable?: unknown }> };
  try { v = JSON.parse(salida.slice(salida.indexOf('{'))); } catch { return salida.trim().slice(0, 4000); }
  const lineas = Object.entries(v.vulnerabilities ?? {}).map(([nombre, x]) => {
    const via = (x.via ?? []).map((y) => (typeof y === 'string' ? y : (y as { title?: string }).title ?? '')).filter(Boolean).join('; ');
    return `- ${nombre}: ${x.severity ?? '?'}${via ? ` (${via})` : ''}${x.fixAvailable ? ' · tiene arreglo' : ''}`;
  });
  return lineas.length ? lineas.slice(0, 40).join('\n') : 'Sin vulnerabilidades conocidas.';
}

/** El mensaje de la revisión de un repositorio para Martín. */
export function mensajeAuditoria(o: { repo: string; archivos: string[]; diff: string; audit: string | null; reportados: Hallazgo[] }): string {
  const ya = o.reportados.map((h) => `- [${h.estado}] ${h.titulo}${h.archivo ? ` (${h.archivo})` : ''}`).join('\n') || 'Ninguno.';
  return [
    `<repositorio>${o.repo}</repositorio>`,
    `<archivos_cambiados>\n${o.archivos.join('\n')}\n</archivos_cambiados>`,
    `<diff>\n${o.diff}\n</diff>`,
    `<npm_audit>\n${o.audit ?? 'No se corrió (sin archivo de bloqueo o sin Docker).'}\n</npm_audit>`,
    `<ya_reportados>\n${ya}\n</ya_reportados>`,
  ].join('\n\n');
}
