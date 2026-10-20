// Fuente de datos del mundo. En la Etapa A es local: carga la foto de ejemplo, recalcula las
// métricas como lo hará el motor y reproduce el guion de la corrida. En la Etapa B se
// reemplaza por GET /api/estado y el WebSocket; el store y los componentes no cambian.

import type { MensajeMundo } from '@jt/shared';
import { useMundo } from '@/store/mundo';
import { numeroCorrida, pasoDe } from '@/carriles';
import { fotoMock } from '@/mock';
import { correrGuion } from '@/mock/guion';
import { calcularMetricas } from '@/mock/metricas';

let iniciado = false;

/** Aplica un mensaje como si llegara por WebSocket. */
export function emitir(m: MensajeMundo) {
  // El guion de ejemplo no mueve a quien está en una junta (en la Etapa B lo decide el servidor).
  const mueve = m.tipo === 'personaje.mover' || m.tipo === 'personaje.ahora' || (m.tipo === 'personaje.estado' && m.estado !== 'en_junta');
  if (mueve && useMundo.getState().personajes[m.id]?.estado === 'en_junta') return;
  useMundo.getState().aplicar(m);
}

export function iniciarFuente() {
  if (iniciado) return;
  iniciado = true;
  useMundo.getState().cargarFoto(fotoMock());

  // Estado del servidor: en la Etapa B sale del WebSocket; aquí, de la conexión del navegador.
  const conexion = () => useMundo.getState().setConexion(navigator.onLine ? 'en_linea' : 'sin_conexion');
  window.addEventListener('online', conexion);
  window.addEventListener('offline', conexion);
  conexion();

  // El motor anota en Actividad el final de cada corrida: terminada, cancelada o fallida.
  const FINAL = { terminada: 'terminada', cancelada: 'cancelada', fallida: 'fallida' } as const;
  useMundo.subscribe((s, previo) => {
    if (s.corridas === previo.corridas) return;
    for (const c of s.corridas) {
      const fin = FINAL[c.estado as keyof typeof FINAL];
      const antes = previo.corridas.find((x) => x.id === c.id)?.estado;
      if (!fin || antes === c.estado) continue;
      const titulo = s.peticiones.find((p) => p.id === c.peticionId)?.texto ?? s.hallazgos.find((h) => h.id === c.hallazgoId)?.titulo ?? '';
      const pr = s.prs.find((p) => p.corridaId === c.id && (p.estado === 'fusionado' || p.estado === 'cerrado'));
      const conPr = pr ? ` · PR #${pr.numero} ${pr.estado === 'fusionado' ? 'fusionado: ya está en producción' : 'cerrado'}` : '';
      emitir({
        tipo: 'notificacion', areaId: pr ? 'devsecops' : pasoDe(c, s.peticiones)?.areaId ?? 'gerencia',
        texto: `Corrida ${numeroCorrida(c.id)} ${fin}: «${titulo}»${conPr}.`, etiqueta: fin === 'terminada' ? undefined : 'IMPORTANTE',
      });
    }
  });

  // El motor recalcula las métricas cada vez que cambian corridas, PRs, issues, hallazgos o decisiones.
  useMundo.subscribe((s, previo) => {
    if (s.corridas === previo.corridas && s.prs === previo.prs && s.issues === previo.issues
      && s.hallazgos === previo.hallazgos && s.decisiones === previo.decisiones) return;
    s.aplicar({ tipo: 'metricas.actualizadas', metricas: calcularMetricas(s) });
  });

  void correrGuion(emitir);
}
