// Avisos al celular (Web Push). En el iPhone solo funcionan con la oficina agregada a la pantalla
// de inicio. El service worker (public/sw.js) muestra el aviso y, al tocarlo, abre esa tarjeta.
import { create } from 'zustand';

export type EstadoAvisos = 'si' | 'instalar' | 'no';

export function estadoAvisos({ ios, instalada, push }: { ios: boolean; instalada: boolean; push: boolean }): EstadoAvisos {
  if (ios && !instalada) return 'instalar';
  return push ? 'si' : 'no';
}

/** Lo que permite este navegador ahora mismo. */
export function avisosDisponibles(): EstadoAvisos {
  if (typeof window === 'undefined') return 'no';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalada = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const push = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return estadoAvisos({ ios, instalada, push });
}

/** ¿Este celular ya está suscrito? Se averigua al cargar. */
export const useAvisos = create<{ activos: boolean }>(() => ({ activos: false }));

const registro = () => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);

/** Registra el service worker (para abrir la tarjeta al tocar un aviso) y lee si ya hay suscripción. */
export async function prepararAvisos() {
  if (avisosDisponibles() !== 'si') return;
  try {
    const sus = await (await registro()).pushManager.getSubscription();
    useAvisos.setState({ activos: !!sus });
  } catch {
    // Sin service worker (por ejemplo, la web sin compilar): los avisos quedan apagados.
  }
}

function claveABytes(base64: string) {
  const b = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** Pide permiso y suscribe este celular. Devuelve el error para mostrar, o null. */
export async function activarAvisos(): Promise<string | null> {
  if (avisosDisponibles() !== 'si') return 'Este navegador no puede recibir avisos.';
  if ((await Notification.requestPermission()) !== 'granted') return 'Sin permiso para avisos: actívalos en Ajustes → Notificaciones → JT Factory.';
  try {
    const r = await fetch('/api/avisos/clave', { credentials: 'same-origin' });
    if (!r.ok) return 'No se pudo pedir la clave de avisos al servidor.';
    const { clave } = (await r.json()) as { clave: string };
    const reg = await registro();
    const sus = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(clave) }));
    const ok = await fetch('/api/avisos/suscripcion', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sus.toJSON()),
    });
    if (!ok.ok) return 'El servidor no aceptó la suscripción.';
    useAvisos.setState({ activos: true });
    return null;
  } catch {
    return 'No se pudieron activar los avisos.';
  }
}

export async function desactivarAvisos(): Promise<void> {
  try {
    const sus = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sus) {
      await fetch('/api/avisos/suscripcion', {
        method: 'DELETE', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sus.endpoint }),
      });
      await sus.unsubscribe();
    }
  } finally {
    useAvisos.setState({ activos: false });
  }
}
