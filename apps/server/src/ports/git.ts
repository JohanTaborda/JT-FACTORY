// Puerto de Git: leer PRs y el resultado de GitHub Actions. En la fase 11 suma clonar, ramas y PR.
import type { PrRemoto } from '../domain/office/engine';

export interface PuertoGit {
  /** Repositorios que ve el token (dueño/nombre). */
  listarRepos(): Promise<string[]>;
  /** PRs abiertos y los cerrados o fusionados desde `desde` (fecha de Bogotá), con su CI. */
  listarPrs(repo: string, desde: string): Promise<PrRemoto[]>;
}
