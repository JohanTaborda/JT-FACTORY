// Adaptador de Web Push: firma con claves VAPID propias (se generan solas la primera vez y se
// guardan en la base de la fábrica, nunca en Git ni en el .env) y envía al servicio del celular
// (Apple o Google). Es gratis: no hay cuenta ni proveedor de por medio.
import * as webpush from 'web-push';
import type { Aviso } from '../../../domain/avisos';
import type { Almacen } from '../../../ports/almacen';
import type { PuertoAvisos, SuscripcionPush } from '../../../ports/avisos';

const AJUSTE_VAPID = 'avisos.vapid';
const VIDA_SEGUNDOS = 86_400;

type Enviar = (s: SuscripcionPush, cuerpo: string, opciones: webpush.RequestOptions) => Promise<{ statusCode: number }>;

export function crearPuertoAvisos({ almacen, contacto, enviar = webpush.sendNotification }: {
  almacen: Almacen;
  /** "mailto:" o "https:" que piden Apple y Google para contactar al remitente. */
  contacto: string;
  enviar?: Enviar;
}): PuertoAvisos {
  let claves = almacen.leerAjuste<{ publicKey: string; privateKey: string }>(AJUSTE_VAPID);
  if (!claves) {
    claves = webpush.generateVAPIDKeys();
    almacen.guardar({ ajustes: { [AJUSTE_VAPID]: claves } });
  }
  const vapidDetails = { subject: contacto, publicKey: claves.publicKey, privateKey: claves.privateKey };

  return {
    clavePublica: () => vapidDetails.publicKey,
    async enviar(s: SuscripcionPush, a: Aviso) {
      try {
        await enviar(s, JSON.stringify(a), { vapidDetails, TTL: VIDA_SEGUNDOS, urgency: 'high' });
        return 'ok';
      } catch (e) {
        const estado = (e as { statusCode?: number }).statusCode;
        return estado === 404 || estado === 410 ? 'vencida' : 'error';
      }
    },
  };
}
