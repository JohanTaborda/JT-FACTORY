// Dobles de los puertos para probar los casos de uso en memoria, sin red ni base de datos.
import type { Decision, LineaActividad, MensajeMundo, PullRequest } from '@jt/shared';
import { msDe } from '@jt/shared';
import type { PrRemoto } from '../src/domain/office/engine';
import type { Almacen, CambiosAlmacen, EventoGuardado } from '../src/ports/almacen';
import { ErrorAccesoGit, type PuertoGit } from '../src/ports/git';
import type { Publicador } from '../src/ports/publicador';
import type { Reloj } from '../src/ports/reloj';
import { AHORA } from './datos';

export class AlmacenMemoria implements Almacen {
  prs: PullRequest[] = [];
  decisiones: Decision[] = [];
  actividad: LineaActividad[] = [];
  eventos: EventoGuardado[] = [];
  guardados = 0;

  leerPrs() { return structuredClone(this.prs); }
  leerDecisiones() { return structuredClone(this.decisiones); }
  leerActividad(limite: number) { return structuredClone(this.actividad.slice(0, limite)); }
  leerHistorial(limite: number) {
    return structuredClone(this.decisiones.filter((d) => d.estado !== 'pendiente')
      .sort((a, b) => (b.resueltaEn ?? '').localeCompare(a.resueltaEn ?? '')).slice(0, limite));
  }
  guardar(c: CambiosAlmacen) {
    this.guardados++;
    for (const pr of c.prs ?? []) this.prs = [pr, ...this.prs.filter((p) => p.repo !== pr.repo || p.numero !== pr.numero)];
    for (const d of c.decisiones ?? []) this.decisiones = [d, ...this.decisiones.filter((x) => x.id !== d.id)];
    this.actividad = [...[...(c.actividad ?? [])].reverse(), ...this.actividad];
    this.eventos.push(...(c.eventos ?? []));
  }
}

export class PublicadorMemoria implements Publicador {
  mensajes: MensajeMundo[] = [];
  publicar(m: MensajeMundo) { this.mensajes.push(m); }
  tipos() { return this.mensajes.map((m) => m.tipo); }
  ultimo<T extends MensajeMundo['tipo']>(tipo: T) {
    return this.mensajes.filter((m): m is Extract<MensajeMundo, { tipo: T }> => m.tipo === tipo).at(-1);
  }
}

export class RelojFijo implements Reloj {
  constructor(public fecha = AHORA, public extraMs = 0) {}
  ahora() { return this.fecha; }
  ms() { return msDe(this.fecha) + this.extraMs; }
  avanzarMs(ms: number) { this.extraMs += ms; }
}

export class GitFalso implements PuertoGit {
  repos: string[] = [];
  prs: Record<string, PrRemoto[]> = {};
  /** Repositorios que fallan con un error cualquiera (por ejemplo, la red). */
  falla = new Set<string>();
  /** Repositorios que responden 403 al token. */
  sinAcceso = new Set<string>();
  /** Error de la lista de repositorios (por ejemplo, 401 con un token inválido). */
  falloRepos: Error | null = null;
  huella = 'h1';
  vence: string | undefined = undefined;
  pedidos: { repo: string; desde: string }[] = [];
  async listarRepos() {
    if (this.falloRepos) throw this.falloRepos;
    return [...this.repos];
  }
  async listarPrs(repo: string, desde: string) {
    this.pedidos.push({ repo, desde });
    if (this.falla.has(repo)) throw new Error(`sin acceso a ${repo}`);
    if (this.sinAcceso.has(repo)) throw new ErrorAccesoGit('sin_acceso', 403, `GitHub no deja leer ${repo} (403).`);
    return structuredClone(this.prs[repo] ?? []);
  }
  token() {
    return this.vence ? { huella: this.huella, vence: this.vence } : { huella: this.huella };
  }
}
