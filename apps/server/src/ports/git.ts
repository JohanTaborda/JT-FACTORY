// Puerto de Git: leer PRs, el resultado de GitHub Actions y lo que se sabe del token. En la fase 11
// suma clonar, ramas y PR.
import type { PrRemoto } from '../domain/office/engine';

/**
 * GitHub rechazó el token (401, "invalido") o no le da acceso a algo que necesita (403,
 * "sin_acceso"). Cualquier otro error (la red, el límite de consultas) no es del token.
 */
export class ErrorAccesoGit extends Error {
  constructor(readonly motivo: 'invalido' | 'sin_acceso', readonly status: number, mensaje: string) {
    super(mensaje);
    this.name = 'ErrorAccesoGit';
  }
}

export interface PuertoGit {
  /** Repositorios que ve el token (dueño/nombre). Lanza ErrorAccesoGit si GitHub rechaza el token. */
  listarRepos(): Promise<string[]>;
  /** PRs abiertos y los cerrados o fusionados desde `desde` (fecha de Bogotá), con su CI. */
  listarPrs(repo: string, desde: string): Promise<PrRemoto[]>;
  /** Huella del token (nunca el token) y su vencimiento según la última respuesta de GitHub. */
  token(): { huella: string; vence?: string };
}

/** PRs de las corridas, con el token de escritura de los agentes (GITHUB_TOKEN_AGENTES). */
export interface PuertoPrs {
  /** Abre el PR de la rama hacia base (develop). Si ya existe uno abierto, devuelve ese. */
  crear(o: { repo: string; rama: string; base: string; titulo: string; cuerpo: string }): Promise<{ numero: number; url: string }>;
  /** Fusiona el PR (merge commit); con sha, solo si el PR sigue en ese commit. */
  fusionar(repo: string, numero: number, sha?: string): Promise<void>;
  /** Borra la rama remota de una corrida cerrada (nunca main ni develop). */
  borrarRama(repo: string, rama: string): Promise<void>;
}
