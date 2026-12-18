// Fuente de datos del mundo. En modo real pide la foto a GET /api/estado y después recibe los
// cambios por WebSocket; si la conexión se cae, vuelve a pedir la foto y coloca a cada personaje
// donde dice el estado. Si no reconecta dentro del margen (MARGEN_SIN_CONEXION_MS), los datos del
// servidor se borran de la memoria para no mostrarlos congelados. En modo Demostración carga la foto de ejemplo de la Etapa A, recalcula
// las métricas en el navegador y reproduce el guion. El store y los componentes no cambian.

import type { FotoServidor, MensajeMundo } from '@jt/shared';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { numeroCorrida, pasoDe } from '@/carriles';
import { areasOficina, personajesOficina } from '@/oficina';
import { fotoMock } from '@/mock';
import { correrGuion } from '@/mock/guion';
import { calcularMetricas } from '@/mock/metricas';
import { DEMOSTRACION } from './modo';
import { juntaEnVivo } from './juntaEnVivo';

let iniciado = false;

/** Aplica un mensaje como si llegara por WebSocket. */
export function emitir(m: MensajeMundo) {
  if (m.tipo === 'junta.actualizada' && juntaEnVivo.id === m.junta.id) { juntaEnVivo.ultima = m.junta; return; }
  // Nadie se mueve mientras está en una junta en curso; al terminarla, el servidor los devuelve.
  const mueve = m.tipo === 'personaje.mover' || m.tipo === 'personaje.ahora' || (m.tipo === 'personaje.estado' && m.estado !== 'en_junta');
  const { personajes, junta } = useMundo.getState();
  if (mueve && personajes[m.id]?.estado === 'en_junta' && junta?.estado !== 'terminada') return;
  useMundo.getState().aplicar(m);
}

export function iniciarFuente() {
  if (iniciado) return;
  iniciado = true;
  if (DEMOSTRACION) iniciarDemostracion();
  else {
    // Al borrar los datos del servidor (sin conexión pasado el margen, 401 o cerrar sesión), la
    // interfaz cierra lo que los mostraba y la junta en vivo se descarta.
    useMundo.subscribe((s, previo) => {
      if (!previo.cargado || s.cargado) return;
      useUi.getState().olvidarServidor();
      juntaEnVivo.id = null;
      juntaEnVivo.ultima = null;
    });
    void conectar();
  }
}

// ---------------------------------------------------------------------------------------
// Modo real: el servidor
// ---------------------------------------------------------------------------------------

const REINTENTO_MS = 3000;
let socket: WebSocket | null = null;
let reintento: ReturnType<typeof setTimeout> | null = null;

const reintentar = () => {
  if (reintento) return;
  reintento = setTimeout(() => { reintento = null; void conectar(); }, REINTENTO_MS);
};

/** Pide la foto y abre el WebSocket. Sin sesión, muestra el inicio de sesión y espera. */
export async function conectar() {
  const mundo = useMundo.getState();
  let respuesta: Response;
  try {
    respuesta = await fetch('/api/estado', { credentials: 'same-origin' });
  } catch {
    mundo.setConexion('sin_conexion');
    return reintentar();
  }
  if (respuesta.status === 401) {
    mundo.setConexion('sin_conexion');
    return mundo.setSesion('requerida');
  }
  if (!respuesta.ok) {
    mundo.setConexion('sin_conexion');
    return reintentar();
  }
  const foto = (await respuesta.json()) as FotoServidor;
  // Sin un paso de corrida nadie trabaja: cada uno, Johan incluido, está sentado en su puesto y quieto.
  // Quien tiene un paso en curso (foto.ahora) teclea; después, los mensajes del servidor
  // (personaje.estado, personaje.mover) los ponen a teclear o a caminar.
  const personajes = personajesOficina().map((p) => ({ ...p, estado: foto.ahora[p.id] ? ('trabajando' as const) : ('inactivo' as const) }));
  mundo.cargarFoto({ ...foto, areas: areasOficina, personajes });
  // Si hay una junta en curso, sus participantes están en la sala (sin animar el camino).
  if (foto.junta && foto.junta.estado !== 'terminada') {
    for (const id of ['johan', ...foto.junta.participantes]) mundo.aplicar({ tipo: 'personaje.estado', id, estado: 'en_junta' });
  }
  abrirSocket();
}

function abrirSocket() {
  socket?.close();
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws`);
  socket = ws;
  ws.onopen = () => useMundo.getState().setConexion('en_linea');
  ws.onmessage = (e) => {
    try {
      emitir(JSON.parse(String(e.data)) as MensajeMundo);
    } catch {
      // Un mensaje que no se entiende no detiene la oficina.
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    // La insignia cambia ya; los datos se borran si no reconecta dentro del margen.
    useMundo.getState().perderConexion();
    reintentar();
  };
}

/** Al cerrar sesión se corta el WebSocket sin reintentar. */
export function desconectar() {
  const ws = socket;
  socket = null;
  ws?.close();
  if (reintento) clearTimeout(reintento);
  reintento = null;
}

// ---------------------------------------------------------------------------------------
// Modo Demostración: el guion de la Etapa A
// ---------------------------------------------------------------------------------------

function iniciarDemostracion() {
  useMundo.getState().cargarFoto(fotoMock());

  // Sin servidor, la insignia sigue la conexión del navegador.
  const conexion = () => useMundo.getState().setConexion(navigator.onLine ? 'en_linea' : 'sin_conexion');
  window.addEventListener('online', conexion);
  window.addEventListener('offline', conexion);
  conexion();

  // Como haría el motor, anota en Actividad el final de cada corrida: terminada, cancelada o fallida.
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

  // Como haría el motor, recalcula las métricas cada vez que cambian corridas, PRs, issues, hallazgos o decisiones.
  useMundo.subscribe((s, previo) => {
    if (s.corridas === previo.corridas && s.prs === previo.prs && s.issues === previo.issues
      && s.hallazgos === previo.hallazgos && s.decisiones === previo.decisiones) return;
    s.aplicar({ tipo: 'metricas.actualizadas', metricas: calcularMetricas(s) });
  });

  void correrGuion(emitir);
}
