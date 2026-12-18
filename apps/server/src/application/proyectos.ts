// Caso de uso: la pantalla de Proyectos de Gerencia (fase 11, parte 4). Lista los proyectos que la
// fábrica tiene en CORRIDAS_DIR (la carpeta proyecto de cada repositorio en seguimiento, en develop)
// y las copias de las corridas con PR abierto, y arranca una vista previa a la vez en Docker con el
// modo de ejemplo que declara el fabrica.json del proyecto. El contenedor no recibe tokens ni
// variables de entorno: lo que se ve son datos de ejemplo, nunca reales.
import type { Corrida, EstadoVistaPrevia, ProyectoLocal } from '@jt/shared';
import { comandoVistaPrevia, configProyecto } from '../domain/carriles/proyecto';
import type { Almacen } from '../ports/almacen';
import type { PuertoCopias } from '../ports/copias';
import type { Publicador } from '../ports/publicador';
import type { PuertoVistaPrevia } from '../ports/vista-previa';
import { AJUSTE_LOCALES, AJUSTE_SEGUIDOS } from './consultar-metricas';

/** El único contenedor de vista previa (hay una a la vez). */
export const NOMBRE_VISTA = 'jtf-vista';
/** Corridas cerradas que se leen para buscar las que tienen PR abierto (las abiertas se leen todas). */
const CORRIDAS_LEIDAS = 50;
/** Líneas de la salida de Docker que se muestran mientras arranca o cuando falla. */
const LINEAS_SALIDA = 15;

export class ErrorProyectos extends Error {
  constructor(mensaje: string, readonly status = 400) { super(mensaje); }
}

export interface DepsProyectos {
  almacen: Pick<Almacen, 'leerAjuste' | 'leerCorridas' | 'leerPeticion'>;
  publicador: Publicador;
  /** null sin CORRIDAS_DIR. */
  copias: PuertoCopias | null;
  vista: PuertoVistaPrevia;
  /** Puerto del PC donde se ve la vista previa (VISTA_PREVIA_PUERTO). */
  puerto: number;
  /** Pausa entre consultas mientras arranca (en las pruebas, inmediata). */
  esperar?: (ms: number) => Promise<void>;
  /** Cuánto se espera a que la app responda (instalar puede tardar). */
  limiteMs?: number;
  intervaloMs?: number;
}

const nombreRepo = (repo: string) => repo.split('/')[1] ?? repo;
/** Volumen de node_modules del proyecto: jtf-p-<nombre>-nm, solo con caracteres válidos para Docker. */
const volumenProyecto = (repo: string) => `jtf-p-${nombreRepo(repo).toLowerCase().replace(/[^a-z0-9_.-]/g, '-')}-nm`;
const volumenCorrida = (c: Pick<Corrida, 'id'>) => `jtf-${c.id}-nm`;
const ultimasLineas = (texto: string) => texto.trimEnd().split('\n').slice(-LINEAS_SALIDA).join('\n');

export function crearProyectos(deps: DepsProyectos) {
  const { almacen, publicador, copias, vista, puerto } = deps;
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const limiteMs = deps.limiteMs ?? 300_000;
  const intervaloMs = deps.intervaloMs ?? 750;

  let actual: EstadoVistaPrevia = { estado: 'apagada' };
  /** Cada apertura tiene su número: una espera vieja nunca pisa el estado de la nueva. */
  let generacion = 0;
  let espera: Promise<void> = Promise.resolve();

  const poner = (e: EstadoVistaPrevia) => {
    actual = e;
    publicador.publicar({ tipo: 'vista.estado', vista: e });
    return e;
  };

  /** Los repositorios en seguimiento y las carpetas locales registradas. */
  const seguidos = () => [...(almacen.leerAjuste<string[]>(AJUSTE_SEGUIDOS) ?? []), ...Object.keys(almacen.leerAjuste<Record<string, string>>(AJUSTE_LOCALES) ?? {})];
  const conPr = () => almacen.leerCorridas(CORRIDAS_LEIDAS)
    .filter((c) => c.estado === 'esperando_aprobacion' && (c.prNumero || c.ramaLocal) && c.carpeta && c.repo);

  async function modoEjemplo(carpeta: string) {
    return !!configProyecto(await copias!.archivosProyecto(carpeta)).vistaPrevia;
  }

  async function deProyecto(repo: string): Promise<ProyectoLocal> {
    const info = await copias!.infoProyecto(repo);
    const base = { id: `p:${repo}`, tipo: 'proyecto' as const, repo };
    if (!info) return { ...base, enCarpeta: false, modoEjemplo: false };
    return { ...base, enCarpeta: true, modoEjemplo: await modoEjemplo(info.carpeta), commit: info.commit };
  }

  async function deCorrida(c: Corrida): Promise<ProyectoLocal> {
    const titulo = c.peticionId ? almacen.leerPeticion(c.peticionId)?.texto : undefined;
    return {
      id: `c:${c.id}`, tipo: 'corrida', repo: c.repo!, enCarpeta: true, modoEjemplo: await modoEjemplo(c.carpeta!),
      corridaId: c.id, prNumero: c.prNumero, prUrl: c.prUrl, ...(titulo ? { titulo } : {}),
    };
  }

  /** La carpeta, el volumen y la config de un proyecto de la lista. */
  async function ubicar(id: string) {
    if (!copias) throw new ErrorProyectos('Falta CORRIDAS_DIR en el .env: la fábrica no tiene carpeta de proyectos.', 503);
    if (id.startsWith('p:')) {
      const repo = seguidos().find((r) => `p:${r}` === id);
      if (repo) {
        const info = await copias.infoProyecto(repo);
        if (!info) throw new ErrorProyectos(`Trae el proyecto de GitHub primero: ${repo} todavía no tiene carpeta.`, 409);
        return { carpeta: info.carpeta, volumen: volumenProyecto(repo), repo };
      }
    } else if (id.startsWith('c:')) {
      const c = conPr().find((x) => `c:${x.id}` === id);
      if (c) return { carpeta: c.carpeta!, volumen: volumenCorrida(c), repo: null };
    }
    throw new ErrorProyectos(`El proyecto ${id} no está en la lista.`, 404);
  }

  /** Espera a que la app responda; si el contenedor se detiene o se agota el tiempo, queda en error. */
  async function esperarLista(gen: number, proyectoId: string) {
    const intentos = Math.max(1, Math.ceil(limiteMs / intervaloMs));
    for (let i = 0; i < intentos; i++) {
      if (gen !== generacion) return;
      if (await vista.responde(puerto)) {
        if (gen === generacion) poner({ estado: 'lista', proyectoId, url: `http://localhost:${puerto}` });
        return;
      }
      const salida = ultimasLineas(await vista.salida(NOMBRE_VISTA).catch(() => ''));
      if (gen !== generacion) return;
      if (!(await vista.corriendo(NOMBRE_VISTA).catch(() => false))) {
        if (gen === generacion) poner({ estado: 'error', proyectoId, error: 'La vista previa se detuvo antes de responder: revisa la salida.', salida });
        return;
      }
      if (salida !== actual.salida) poner({ estado: 'arrancando', proyectoId, salida });
      await esperar(intervaloMs);
    }
    if (gen !== generacion) return;
    await vista.detener(NOMBRE_VISTA).catch(() => {});
    poner({ estado: 'error', proyectoId, error: `La vista previa no respondió en ${Math.round(limiteMs / 1000)} segundos: revisa la salida.`, salida: actual.salida });
  }

  return {
    estado: () => actual,

    /** Espera a que termine la espera en curso (para las pruebas y el apagado). */
    esperar: () => espera,

    async listar(): Promise<{ proyectos: ProyectoLocal[]; vista: EstadoVistaPrevia }> {
      if (!copias) return { proyectos: [], vista: actual };
      const proyectos = await Promise.all([...seguidos().map(deProyecto), ...conPr().map(deCorrida)]);
      return { proyectos, vista: actual };
    },

    /** Crea (o actualiza) la carpeta proyecto de un repositorio en seguimiento con develop. */
    async traer(repo: string): Promise<ProyectoLocal> {
      if (!copias) throw new ErrorProyectos('Falta CORRIDAS_DIR en el .env: la fábrica no tiene carpeta de proyectos.', 503);
      const seguido = seguidos().find((r) => r.toLowerCase() === repo.toLowerCase());
      if (!seguido) throw new ErrorProyectos(`El repositorio ${repo} no está en el seguimiento de la fábrica.`);
      await copias.actualizarProyecto(seguido);
      return deProyecto(seguido);
    },

    /** Arranca la vista previa de un proyecto (la anterior se detiene antes). */
    async abrir(id: string): Promise<EstadoVistaPrevia> {
      const { carpeta, volumen, repo } = await ubicar(id);
      const gen = ++generacion;
      await vista.detener(NOMBRE_VISTA).catch(() => {});
      // La carpeta proyecto solo se actualiza sola al fusionar una corrida: antes de arrancar se trae
      // develop, para que cuente también lo fusionado a mano. Sin red, sigue con lo que hay.
      if (repo) await copias!.actualizarProyecto(repo).catch(() => {});
      const archivos = await copias!.archivosProyecto(carpeta);
      const config = configProyecto(archivos);
      const comando = comandoVistaPrevia(config, puerto, archivos.bloqueos);
      if (!comando) return poner({ estado: 'sin_modo', proyectoId: id });
      try {
        await vista.arrancar({ nombre: NOMBRE_VISTA, carpeta, imagen: config.imagen, comando, volumen, puerto });
      } catch (e) {
        return poner({ estado: 'error', proyectoId: id, error: `No se pudo arrancar la vista previa: ${e instanceof Error ? e.message : String(e)}. ¿Está abierto Docker Desktop?` });
      }
      const e = poner({ estado: 'arrancando', proyectoId: id });
      espera = esperarLista(gen, id);
      return e;
    },

    /** Detiene la vista previa. */
    async cerrar(): Promise<EstadoVistaPrevia> {
      generacion++;
      await vista.detener(NOMBRE_VISTA).catch(() => {});
      return actual.estado === 'apagada' ? actual : poner({ estado: 'apagada' });
    },

    /** Antes de borrar la copia de una corrida: si su vista previa está abierta, se detiene. */
    async alLimpiarCorrida(corridaId: string) {
      if (actual.proyectoId !== `c:${corridaId}` || actual.estado === 'apagada') return;
      generacion++;
      await vista.detener(NOMBRE_VISTA).catch(() => {});
      poner({ estado: 'apagada' });
    },

    /** Al arrancar o apagar la fábrica: borra un contenedor que haya quedado de antes. */
    async limpiar() {
      generacion++;
      await vista.detener(NOMBRE_VISTA).catch(() => {});
      actual = { estado: 'apagada' };
    },
  };
}

export type Proyectos = ReturnType<typeof crearProyectos>;
