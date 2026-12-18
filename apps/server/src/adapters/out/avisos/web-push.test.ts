import { describe, expect, it } from 'vitest';
import { AlmacenMemoria } from '../../../../test/dobles';
import { crearPuertoAvisos } from './web-push';

const sus = { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'p', auth: 'a' } };
const aviso = { titulo: 'Revisar PR', cuerpo: 'PR #7', decisionId: 'd-1', area: 'devsecops' as const };

describe('adaptador de Web Push', () => {
  it('genera las claves una vez y las reutiliza en el siguiente arranque', () => {
    const almacen = new AlmacenMemoria();
    const a = crearPuertoAvisos({ almacen, contacto: 'mailto:avisos@example.com' }).clavePublica();
    const b = crearPuertoAvisos({ almacen, contacto: 'mailto:avisos@example.com' }).clavePublica();
    expect(a).toMatch(/^[\w-]{80,}$/);
    expect(b).toBe(a);
  });

  it('manda solo el aviso, con 24 h de vida; 404 o 410 es una suscripción vencida', async () => {
    const enviados: { cuerpo: string; ttl?: number }[] = [];
    let estado = 201;
    const puerto = crearPuertoAvisos({
      almacen: new AlmacenMemoria(), contacto: 'mailto:avisos@example.com',
      enviar: async (_s, cuerpo, opciones) => {
        enviados.push({ cuerpo, ttl: opciones.TTL });
        if (estado >= 400) throw Object.assign(new Error('push'), { statusCode: estado });
        return { statusCode: estado };
      },
    });
    expect(await puerto.enviar(sus, aviso)).toBe('ok');
    expect(JSON.parse(enviados[0].cuerpo)).toEqual(aviso);
    expect(enviados[0].ttl).toBe(86_400);
    estado = 410;
    expect(await puerto.enviar(sus, aviso)).toBe('vencida');
    estado = 404;
    expect(await puerto.enviar(sus, aviso)).toBe('vencida');
    estado = 500;
    expect(await puerto.enviar(sus, aviso)).toBe('error');
  });
});
