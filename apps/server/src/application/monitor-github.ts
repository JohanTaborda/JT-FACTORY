// Lo último que se supo del token de GitHub: lo usan las reglas de alerta (token inválido, sin
// acceso o por vencer) y la insignia del servidor en la barra superior (mensaje servidor.estado).
import type { EstadoServidor } from '@jt/shared';
import type { AccesoGithub } from '../domain/office/alerts';
import type { Publicador } from '../ports/publicador';

export interface MonitorGithub {
  /** null sin GITHUB_TOKEN o antes de la primera consulta: sus alertas no se tocan. */
  acceso(): AccesoGithub | null;
  servidor(): EstadoServidor;
  actualizar(acceso: AccesoGithub): void;
}

function estadoServidor(a: AccesoGithub): EstadoServidor {
  if (a.estado === 'invalido') return { github: 'invalido', motivo: 'GitHub rechaza el token (401). Revisa GITHUB_TOKEN en apps/server/.env.' };
  if (a.estado === 'sin_acceso') return { github: 'sin_acceso', motivo: `El token no puede leer ${[...(a.sinAcceso ?? [])].sort().join(', ')} (403).` };
  return a.vence ? { github: 'ok', tokenGithubVence: a.vence } : { github: 'ok' };
}

export function crearMonitorGithub({ publicador, tieneToken }: { publicador: Publicador; tieneToken: boolean }): MonitorGithub {
  let acceso: AccesoGithub | null = null;
  let servidor: EstadoServidor = tieneToken ? { github: 'revisando' } : { github: 'sin_token', motivo: 'Falta GITHUB_TOKEN en apps/server/.env.' };
  return {
    acceso: () => acceso,
    servidor: () => servidor,
    actualizar(nuevo) {
      acceso = nuevo;
      const s = estadoServidor(nuevo);
      if (JSON.stringify(s) === JSON.stringify(servidor)) return;
      servidor = s;
      publicador.publicar({ tipo: 'servidor.estado', servidor: s });
    },
  };
}
