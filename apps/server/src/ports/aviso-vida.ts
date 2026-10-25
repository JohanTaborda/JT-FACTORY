// Puerto del aviso de vida (Healthchecks.io): el servidor avisa cada 5 minutos que sigue vivo; si
// deja de hacerlo, a Johan le llega un correo. Sale del servidor, así funciona con la oficina privada.
export interface AvisoVida {
  /** `ok` en false avisa una falla (la base no contesta) para que el correo llegue de inmediato. */
  avisar(ok: boolean): Promise<void>;
}
