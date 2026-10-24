// Lo último que se supo del token de GitHub: lo usan las reglas de alerta (token inválido, sin
// acceso o por vencer) y la insignia del servidor en la barra superior (mensaje servidor.estado).
import type { EstadoServidor } from '@jt/shared';
import type { AccesoGithub } from '../domain/office/alerts';
import type { Publicador } from '../ports/publicador';
import { crearEstadoServidor, type EstadoServidorVivo } from './estado-servidor';

export interface MonitorGithub {
  /** null sin GITHUB_TOKEN o antes de la primera consulta: sus alertas no se tocan. */
  acceso(): AccesoGithub | null;
  servidor(): EstadoServidor;
  actualizar(acceso: AccesoGithub): void;
  /** El estado del servidor que comparte con el monitor de Claude. */
  estado: EstadoServidorVivo;
}

function estadoGithub(a: AccesoGithub): Partial<EstadoServidor> {
  if (a.estado === 'invalido') return { github: 'invalido', motivo: 'GitHub rechaza el token (401). Revisa GITHUB_TOKEN en el .env del servidor.', tokenGithubVence: undefined };
  if (a.estado === 'sin_acceso') return { github: 'sin_acceso', motivo: `El token no puede leer ${[...(a.sinAcceso ?? [])].sort().join(', ')} (403).`, tokenGithubVence: undefined };
  return { github: 'ok', motivo: undefined, tokenGithubVence: a.vence };
}

export function crearMonitorGithub({ publicador, tieneToken, estado }: { publicador: Publicador; tieneToken: boolean; estado?: EstadoServidorVivo }): MonitorGithub {
  let acceso: AccesoGithub | null = null;
  const inicial: Partial<EstadoServidor> = tieneToken ? { github: 'revisando' } : { github: 'sin_token', motivo: 'Falta GITHUB_TOKEN en el .env del servidor.' };
  const vivo = estado ?? crearEstadoServidor(publicador, inicial as EstadoServidor);
  if (estado) estado.actualizar(inicial);
  return {
    acceso: () => acceso,
    servidor: () => vivo.leer(),
    estado: vivo,
    actualizar(nuevo) {
      acceso = nuevo;
      vivo.actualizar(estadoGithub(nuevo));
    },
  };
}
