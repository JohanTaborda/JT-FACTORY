// Dónde se abre la vista previa de un proyecto. En el PC, en su puerto local. Desde el celular, por
// Tailscale: `tailscale serve --https=8443` la publica en el puerto 8443 de la misma dirección .ts.net.
export const PUERTO_TAILSCALE_VISTA = 8443;

export function urlVistaPrevia(loc: { protocol: string; hostname: string }, puertoLocal: number): string {
  if (loc.protocol === 'https:' && loc.hostname.endsWith('.ts.net')) return `https://${loc.hostname}:${PUERTO_TAILSCALE_VISTA}/`;
  return `http://localhost:${puertoLocal}/`;
}
