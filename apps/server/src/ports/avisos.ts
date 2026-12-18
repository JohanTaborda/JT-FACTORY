// Puerto de avisos al celular (Web Push). El adaptador firma y envía; la aplicación decide a quién.
import type { Aviso } from '../domain/avisos';

/** Lo que entrega el navegador al suscribirse (PushSubscription.toJSON()). */
export interface SuscripcionPush {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PuertoAvisos {
  /** 'vencida': el servicio dice que esa suscripción ya no existe (se borra). */
  enviar(s: SuscripcionPush, a: Aviso): Promise<'ok' | 'vencida' | 'error'>;
  clavePublica(): string;
}
