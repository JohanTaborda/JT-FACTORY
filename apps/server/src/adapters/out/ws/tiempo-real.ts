// Adaptador de salida: envía cada cambio del mundo a los navegadores conectados por WebSocket.
import type { MensajeMundo } from '@jt/shared';
import type { WebSocket } from '@fastify/websocket';
import type { Publicador } from '../../../ports/publicador';

const ABIERTO = 1;

export class TiempoRealWs implements Publicador {
  private clientes = new Set<WebSocket>();

  conectar(socket: WebSocket) {
    this.clientes.add(socket);
    socket.on('close', () => this.clientes.delete(socket));
    socket.on('error', () => this.clientes.delete(socket));
  }

  publicar(mensaje: MensajeMundo) {
    const texto = JSON.stringify(mensaje);
    for (const c of this.clientes) if (c.readyState === ABIERTO) c.send(texto);
  }

  get conectados() {
    return this.clientes.size;
  }
}
