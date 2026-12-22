// Dobles de los puertos para probar los casos de uso en memoria, sin red ni base de datos.
import type { ArchivoAdjunto, Corrida, Decision, Hallazgo, IssueSentry, Junta, LineaActividad, Memoria, MensajeMundo, Peticion, PullRequest } from '@jt/shared';
import { msDe } from '@jt/shared';
import type { PrRemoto } from '../src/domain/office/engine';
import type { ArranqueVista, PuertoVistaPrevia } from '../src/ports/vista-previa';
import type { Almacen, CambiosAlmacen, ConversacionGuardada, EventoGuardado } from '../src/ports/almacen';
import type { RegistroConsumo } from '../src/domain/ia/consumo';
import type { LlamadaIA, PuertoIA, RespuestaIA } from '../src/ports/modelo-ia';
import { ErrorAccesoGit, type PuertoGit } from '../src/ports/git';
import type { Publicador } from '../src/ports/publicador';
import type { Reloj } from '../src/ports/reloj';
import type { PuertoRespaldos } from '../src/ports/respaldos';
import type { DiffAuditoria, PuertoCopias } from '../src/ports/copias';
import type { EjecucionContenedor, PuertoContenedor, ResultadoContenedor } from '../src/ports/contenedor';
import type { PuertoPrs } from '../src/ports/git';
import type { PuertoStitch } from '../src/ports/stitch';
import type { PuertoArchivosCorrida } from '../src/ports/archivos-corrida';
import type { PuertoAdjuntos } from '../src/ports/adjuntos';
import type { PuertoImportador } from '../src/ports/importador';
import type { EntradaZip, PlanImportacion } from '../src/domain/carriles/zip';
import type { ArchivosProyecto } from '../src/domain/carriles/proyecto';
import { AHORA } from './datos';
import type { PuertoAvisos, SuscripcionPush } from '../src/ports/avisos';
import type { Aviso } from '../src/domain/avisos';

export class AlmacenMemoria implements Almacen {
  prs: PullRequest[] = [];
  decisiones: Decision[] = [];
  actividad: LineaActividad[] = [];
  eventos: EventoGuardado[] = [];
  conversaciones: ConversacionGuardada[] = [];
  memorias: Memoria[] = [];
  juntas: Junta[] = [];
  consumo: RegistroConsumo[] = [];
  ajustes: Record<string, unknown> = {};
  peticiones: Peticion[] = [];
  corridas: Corrida[] = [];
  hallazgos: Hallazgo[] = [];
  issues: IssueSentry[] = [];
  guardados = 0;
  /** La base deja de contestar (para probar /salud). */
  roto = false;

  leerPrs() { return structuredClone(this.prs); }
  leerDecisiones() { return structuredClone(this.decisiones); }
  leerActividad(limite: number) { return structuredClone(this.actividad.slice(0, limite)); }
  leerHistorial(limite: number) {
    return structuredClone(this.decisiones.filter((d) => d.estado !== 'pendiente')
      .sort((a, b) => (b.resueltaEn ?? '').localeCompare(a.resueltaEn ?? '')).slice(0, limite));
  }
  leerConversacion(personajeId: string) {
    return structuredClone(this.conversaciones.find((c) => c.coordinadorId === personajeId && c.estado === 'abierta') ?? null);
  }
  leerConversacionPorId(id: string) { return structuredClone(this.conversaciones.find((c) => c.id === id) ?? null); }
  leerConversacionesAbiertas() { return structuredClone(this.conversaciones.filter((c) => c.estado === 'abierta')); }
  leerMemorias(personajeId: string) { return structuredClone(this.memorias.filter((m) => m.coordinadorId === personajeId)); }
  leerJunta(id: string) { return structuredClone(this.juntas.find((j) => j.id === id) ?? null); }
  leerJuntaActiva() { return structuredClone(this.juntas.find((j) => j.estado !== 'terminada') ?? null); }
  leerJuntas(limite: number) {
    return structuredClone(this.juntas.filter((j) => j.estado === 'terminada').sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, limite));
  }
  leerConsumo(desde: string) { return structuredClone(this.consumo.filter((r) => r.fecha >= desde)); }
  leerAjuste<T>(clave: string) { return (structuredClone(this.ajustes[clave]) as T | undefined) ?? null; }
  leerPeticiones(limite: number) { return structuredClone([...this.peticiones].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, limite)); }
  leerPeticion(id: string) { return structuredClone(this.peticiones.find((p) => p.id === id) ?? null); }
  leerHallazgos() { return [...this.hallazgos].sort((a, b) => b.fecha.localeCompare(a.fecha)); }
  leerIssues() { return [...this.issues].sort((a, b) => b.visto.localeCompare(a.visto)); }
  leerCorridas(limiteCerradas: number) {
    const abierta = (c: Corrida) => c.estado === 'en_cola' || c.estado === 'en_curso' || c.estado === 'esperando_aprobacion';
    return structuredClone([
      ...this.corridas.filter(abierta).sort((a, b) => a.inicio.localeCompare(b.inicio)),
      ...this.corridas.filter((c) => !abierta(c)).sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, limiteCerradas),
    ]);
  }
  comprobar() { if (this.roto) throw new Error('base rota'); }
  guardar(c: CambiosAlmacen) {
    this.guardados++;
    for (const pr of c.prs ?? []) this.prs = [pr, ...this.prs.filter((p) => p.repo !== pr.repo || p.numero !== pr.numero)];
    for (const d of c.decisiones ?? []) this.decisiones = [d, ...this.decisiones.filter((x) => x.id !== d.id)];
    this.actividad = [...[...(c.actividad ?? [])].reverse(), ...this.actividad];
    this.eventos.push(...(c.eventos ?? []));
    for (const x of c.conversaciones ?? []) this.conversaciones = [...this.conversaciones.filter((y) => y.id !== x.id), structuredClone(x)];
    for (const x of c.memorias ?? []) this.memorias = [...this.memorias.filter((y) => y.id !== x.id), structuredClone(x)];
    for (const x of c.juntas ?? []) this.juntas = [...this.juntas.filter((y) => y.id !== x.id), structuredClone(x)];
    this.consumo.push(...structuredClone(c.consumo ?? []));
    Object.assign(this.ajustes, structuredClone(c.ajustes ?? {}));
    for (const x of c.peticiones ?? []) this.peticiones = [...this.peticiones.filter((y) => y.id !== x.id), structuredClone(x)];
    for (const x of c.corridas ?? []) this.corridas = [...this.corridas.filter((y) => y.id !== x.id), structuredClone(x)];
    for (const x of c.hallazgos ?? []) this.hallazgos = [...this.hallazgos.filter((y) => y.id !== x.id), structuredClone(x)];
    for (const x of c.issues ?? []) this.issues = [...this.issues.filter((y) => y.id !== x.id), structuredClone(x)];
    this.juntas = this.juntas.filter((j) => !c.borrar?.juntas?.includes(j.id));
    this.memorias = this.memorias.filter((m) => !c.borrar?.memorias?.includes(m.id));
    this.prs = this.prs.filter((p) => !c.borrar?.prs?.some((b) => b.repo === p.repo && b.numero === p.numero));
  }
}

/**
 * Doble del puerto de IA: nunca llama a Claude. Responde con lo que se le programa (por defecto,
 * un texto fijo), entrega el texto por partes si se pide streaming y registra cada llamada.
 */
export class IaFalsa implements PuertoIA {
  llamadas: LlamadaIA[] = [];
  /** Las llamadas tal cual, con sus funciones (consultarCorrida): para usarlas en las pruebas. */
  originales: LlamadaIA[] = [];
  /** Respuestas en orden; cuando se acaban, repite `porDefecto`. Una función recibe la llamada. */
  respuestas: (string | ((l: LlamadaIA) => string) | Error)[] = [];
  porDefecto = 'Respuesta de prueba.';
  consumo = { entrada: 1000, salida: 200, cacheEscritura: 100, cacheLectura: 3000 };
  huellaToken = 'c1';

  huella() { return this.huellaToken; }

  async responder(l: LlamadaIA, alFragmento?: (t: string) => void): Promise<RespuestaIA> {
    // La función "ejecutar" (Docker) no se puede clonar: se anota que estaba, sin la función.
    const { ejecutar, ...herramientas } = l.herramientas ?? {};
    const { consultarCorrida, ...resto } = l;
    this.originales.push(l);
    this.llamadas.push(structuredClone({
      ...resto,
      ...(l.herramientas ? { herramientas: { ...herramientas, ...(ejecutar ? { conEjecutar: true } : {}) } as LlamadaIA['herramientas'] } : {}),
      ...(consultarCorrida ? { conConsulta: true } : {}),
    } as LlamadaIA));
    const r = this.respuestas.shift() ?? this.porDefecto;
    if (r instanceof Error) throw r;
    const texto = typeof r === 'function' ? r(l) : r;
    if (alFragmento) for (const parte of texto.match(/.{1,5}/gs) ?? []) alFragmento(parte);
    return { texto, consumo: [{ modelo: l.modelo.modelo, ...this.consumo }] };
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
  /** Repositorios en los que GitHub rechaza el token (401) al leer sus PRs. */
  invalido = new Set<string>();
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
    if (this.invalido.has(repo)) throw new ErrorAccesoGit('invalido', 401, 'GitHub rechaza el token (401).');
    return structuredClone(this.prs[repo] ?? []);
  }
  token() {
    return this.vence ? { huella: this.huella, vence: this.vence } : { huella: this.huella };
  }
}

/** Doble del puerto de respaldos: una carpeta en memoria que puede fallar al copiar o al borrar. */
export class RespaldosFalsos implements PuertoRespaldos {
  archivos: string[] = [];
  falla: Error | null = null;
  fallaBorrar: Error | null = null;
  async crear(nombre: string) {
    if (this.falla) throw this.falla;
    this.archivos = [...this.archivos.filter((a) => a !== nombre), nombre];
  }
  async listar() { return [...this.archivos]; }
  async borrar(nombre: string) {
    if (this.fallaBorrar) throw this.fallaBorrar;
    this.archivos = this.archivos.filter((a) => a !== nombre);
  }
}

/** Doble del puerto de copias: no clona nada; anota qué se pidió y puede fallar. */
export class CopiasFalsas implements PuertoCopias {
  preparadas: { repo: string; carpeta: string }[] = [];
  falla: Error | null = null;
  /** Lo que devuelve cambiados() (lo que "escribió" el agente); guardar() lo vacía. */
  cambios: string[] = [];
  commits: { carpeta: string; mensaje: string; sha: string }[] = [];
  ramas: { carpeta: string; rama: string }[] = [];
  subidas: { carpeta: string; rama: string }[] = [];
  borradas: string[] = [];
  proyectos: string[] = [];
  estadoProyecto: 'clonado' | 'actualizado' | 'sucio' = 'actualizado';
  archivos: ArchivosProyecto = { packageJson: '{"scripts":{"test":"vitest run"}}', bloqueos: ['package-lock.json'] };
  carpetaDe(repo: string, corridaId: string, resumen: string) { return `C:/corridas/${repo.replace('local:', 'local-').split('/').pop()}/${corridaId}-${resumen.slice(0, 10)}`; }
  async preparar(repo: string, carpeta: string) {
    if (this.falla) throw this.falla;
    this.preparadas.push({ repo, carpeta });
    return carpeta;
  }
  async rama(carpeta: string, rama: string) { this.ramas.push({ carpeta, rama }); }
  carpetaAuditoria(repo: string, fecha: string) { return `C:/corridas/${repo.replace('local:', 'local-').split('/').pop()}/auditoria-${fecha.slice(0, 10).replaceAll('-', '')}`; }
  /** Lo que devuelve diffDesde() por repositorio (por la carpeta); sin entrada, sin cambios. */
  diffs: Record<string, DiffAuditoria> = {};
  /** Las llamadas a diffDesde(): carpeta, base y ventana. */
  pedidosDiff: { carpeta: string; base: string | null; ventanaDias: number }[] = [];
  async diffDesde(carpeta: string, base: string | null, ventanaDias: number): Promise<DiffAuditoria> {
    this.pedidosDiff.push({ carpeta, base, ventanaDias });
    const nombre = Object.keys(this.diffs).find((r) => carpeta.includes(`/${r.split('/').pop()}/`));
    return nombre ? this.diffs[nombre]! : { diff: '', archivos: [], cabeza: base ?? 'c0', desde: base };
  }
  async guardar(carpeta: string, mensaje: string, archivos?: string[]) {
    const van = archivos ? this.cambios.filter((f) => archivos.includes(f)) : this.cambios;
    if (!van.length) return null;
    const sha = `s${this.commits.length + 1}`;
    this.commits.push({ carpeta, mensaje, sha });
    this.cambios = this.cambios.filter((f) => !van.includes(f));
    return sha;
  }
  descartes = 0;
  async descartar(_carpeta: string) { this.descartes++; this.cambios = []; }
  async cambiados(_carpeta: string, _desde: string) { return [...this.cambios]; }
  async cabeza(_carpeta: string) { return this.commits.at(-1)?.sha ?? 's0'; }
  async diff(_carpeta: string) { return this.commits.map((c) => c.mensaje).join(' | '); }
  async subir(carpeta: string, rama: string) { this.subidas.push({ carpeta, rama }); }
  /** Si tiene un error, borrar falla (por ejemplo, la vista previa tiene la carpeta abierta). */
  fallaBorrar: Error | null = null;
  async borrar(carpeta: string) {
    if (this.fallaBorrar) throw this.fallaBorrar;
    this.borradas.push(carpeta);
  }
  async actualizarProyecto(repo: string) { this.proyectos.push(repo); return this.estadoProyecto; }
  /** Lo que devuelve archivosProyecto() por carpeta; si una carpeta no está, devuelve `archivos`. */
  archivosPorCarpeta: Record<string, ArchivosProyecto> = {};
  async archivosProyecto(carpeta: string) { return this.archivosPorCarpeta[carpeta] ?? this.archivos; }
  /** La carpeta proyecto de cada repositorio (sin entrada: todavía no existe). */
  info: Record<string, { carpeta: string; commit: { sha: string; mensaje: string; fecha: string } }> = {};
  async infoProyecto(repo: string) { return this.info[repo] ?? null; }
  /** Carpeta local: ramas entregadas, ramas borradas, lo que responde la revisión y lo que se valida. */
  entregadas: { carpeta: string; rama: string }[] = [];
  ramasLocalesBorradas: { repo: string; rama: string }[] = [];
  estadoLocal: 'abierta' | 'fusionada' | 'borrada' = 'abierta';
  /** Si tiene texto, validarLocal falla con ese mensaje. */
  rechazoLocal: string | null = null;
  async entregarLocal(carpeta: string, rama: string) { this.entregadas.push({ carpeta, rama }); }
  async validarLocal(ruta: string) {
    if (this.rechazoLocal) throw new Error(this.rechazoLocal);
    return ruta.split(/[\\/]/).pop()!.toLowerCase();
  }
  async estadoRamaLocal(_repo: string, _rama: string, _sha: string) { return this.estadoLocal; }
  async borrarRamaLocal(repo: string, rama: string) { this.ramasLocalesBorradas.push({ repo, rama }); }
}

/** Doble de Docker: devuelve los resultados en orden (por defecto, código 0) y anota los comandos. */
export class ContenedorFalso implements PuertoContenedor {
  ejecuciones: EjecucionContenedor[] = [];
  resultados: (Partial<ResultadoContenedor> | ((e: EjecucionContenedor) => Partial<ResultadoContenedor>))[] = [];
  volumenesBorrados: string[] = [];
  async ejecutar(e: EjecucionContenedor): Promise<ResultadoContenedor> {
    this.ejecuciones.push(e);
    const r = this.resultados.shift() ?? {};
    return { codigo: 0, salida: 'ok', agotado: false, ...(typeof r === 'function' ? r(e) : r) };
  }
  async borrarVolumen(nombre: string) { this.volumenesBorrados.push(nombre); }
}

/** Doble de los PRs con el token de los agentes. */
export class PrsFalsos implements PuertoPrs {
  creados: { repo: string; rama: string; base: string; titulo: string; cuerpo: string }[] = [];
  fusionados: { repo: string; numero: number; sha?: string }[] = [];
  ramasBorradas: string[] = [];
  fallaFusion: Error | null = null;
  /** Errores de los próximos intentos de abrir el PR, en orden. */
  fallasCrear: Error[] = [];
  intentosCrear = 0;
  async crear(o: { repo: string; rama: string; base: string; titulo: string; cuerpo: string }) {
    this.intentosCrear++;
    const falla = this.fallasCrear.shift();
    if (falla) throw falla;
    this.creados.push(o);
    return { numero: 8, url: `https://github.com/${o.repo}/pull/8` };
  }
  async fusionar(repo: string, numero: number, sha?: string) {
    if (this.fallaFusion) throw this.fallaFusion;
    this.fusionados.push({ repo, numero, sha });
  }
  async borrarRama(_repo: string, rama: string) { this.ramasBorradas.push(rama); }
}

/** Doble de Stitch: proyectos y pantallas en memoria; puede fallar al crear o al descargar. */
export class StitchFalso implements PuertoStitch {
  mcp = { url: 'https://stitch.ejemplo/mcp', encabezados: { 'X-Goog-Api-Key': 'clave-de-prueba' } };
  proyectos: string[] = [];
  descargas: string[] = [];
  fallaCrear: Error | null = null;
  fallaDescarga: Error | null = null;
  async crearProyecto(titulo: string) {
    if (this.fallaCrear) throw this.fallaCrear;
    this.proyectos.push(titulo);
    return `projects/${this.proyectos.length}00`;
  }
  async imagenDePantalla(pantalla: string) {
    if (this.fallaDescarga) throw this.fallaDescarga;
    this.descargas.push(pantalla);
    return new TextEncoder().encode(`png de ${pantalla}`);
  }
}

/** Doble de los archivos de la corrida (las imágenes del diseño). */
export class ArchivosFalsos implements PuertoArchivosCorrida {
  archivos = new Map<string, Uint8Array>();
  copias: { corridaId: string; carpeta: string }[] = [];
  async guardar(corridaId: string, archivo: string, datos: Uint8Array) { this.archivos.set(`${corridaId}/${archivo}`, datos); }
  async leer(corridaId: string, archivo: string) { return this.archivos.get(`${corridaId}/${archivo}`) ?? null; }
  async copiarALaCopia(corridaId: string, carpeta: string) { this.copias.push({ corridaId, carpeta }); return '.fabrica/diseno'; }
  /** Lo escrito en la copia (el diseño en docs/diseno/); `alEscribir` lo avisa a las copias falsas para el commit. */
  escritos: { carpeta: string; ruta: string; datos: Uint8Array }[] = [];
  alEscribir: (ruta: string) => void = () => {};
  async escribirEnLaCopia(carpeta: string, ruta: string, datos: Uint8Array) { this.escritos.push({ carpeta, ruta, datos }); this.alEscribir(ruta); }
}

/** Doble de los adjuntos: en memoria, con ids correlativos. */
/** Doble del importador de ZIP: responde las entradas que diga la prueba y anota lo extraído. */
export class ImportadorFalso implements PuertoImportador {
  entradas: EntradaZip[] = [{ nombre: 'mi-app/package.json', tamano: 2 }, { nombre: 'mi-app/.env', tamano: 1 }];
  enlaces: string[] = [];
  raizArchivos = ['README.md'];
  extraidos: { plan: PlanImportacion; carpeta: string }[] = [];
  leer(_datos: Uint8Array) { return { entradas: this.entradas, enlaces: this.enlaces }; }
  async extraer(_datos: Uint8Array, plan: PlanImportacion, carpeta: string) { this.extraidos.push({ plan, carpeta }); }
  async raiz(_carpeta: string) { return this.raizArchivos; }
}

export class AdjuntosFalsos implements PuertoAdjuntos {
  guardados = new Map<string, { adjunto: ArchivoAdjunto; datos: Uint8Array }>();
  copias: { nombres: string[]; carpeta: string }[] = [];
  borrados: string[] = [];
  huerfanos: { conservar: string[]; edadMs: number }[] = [];
  /** Si copiar falla (por ejemplo, disco lleno). */
  fallaCopia: Error | null = null;
  async guardar(a: Pick<ArchivoAdjunto, 'nombre' | 'tipo' | 'tamano'>, datos: Uint8Array) {
    const id = `a-${String(this.guardados.size + 1).padStart(16, '0')}`;
    this.guardados.set(id, { adjunto: { ...a, id }, datos });
    return id;
  }
  async leer(id: string) { return this.guardados.get(id)?.adjunto ?? null; }
  async datos(id: string) { return this.guardados.get(id)?.datos ?? null; }
  async copiarALaCopia(adjuntos: ArchivoAdjunto[], carpeta: string) {
    if (this.fallaCopia) throw this.fallaCopia;
    this.copias.push({ nombres: adjuntos.map((a) => a.nombre), carpeta });
    return '.fabrica/adjuntos';
  }
  async borrar(ids: string[]) { this.borrados.push(...ids); for (const id of ids) this.guardados.delete(id); }
  async borrarHuerfanos(conservar: string[], edadMs: number) { this.huerfanos.push({ conservar, edadMs }); }
}

/** Doble de la vista previa: guarda lo que se arrancó y responde según lo que diga la prueba. */
export class VistaFalsa implements PuertoVistaPrevia {
  arrancadas: ArranqueVista[] = [];
  detenidas: string[] = [];
  /** Si arrancar falla (por ejemplo, Docker cerrado). */
  falla: Error | null = null;
  /** Cuántas consultas tarda en responder (Infinity: nunca). */
  respondeTras = 0;
  consultas = 0;
  sigueCorriendo = true;
  texto = 'instalando…';
  async arrancar(a: ArranqueVista) { if (this.falla) throw this.falla; this.arrancadas.push(a); this.consultas = 0; }
  async detener(nombre: string) { this.detenidas.push(nombre); }
  async corriendo() { return this.sigueCorriendo; }
  async salida() { return this.texto; }
  async responde() { this.consultas++; return this.consultas > this.respondeTras; }
}

/** Avisos al celular falsos: anota cada envío y responde lo que diga `respuestas` por endpoint. */
export class PuertoAvisosFalso implements PuertoAvisos {
  enviados: { endpoint: string; aviso: Aviso }[] = [];
  respuestas: Record<string, 'ok' | 'vencida' | 'error'> = {};
  async enviar(s: SuscripcionPush, aviso: Aviso) {
    this.enviados.push({ endpoint: s.endpoint, aviso });
    return this.respuestas[s.endpoint] ?? 'ok';
  }
  clavePublica() { return 'clave-publica-de-prueba'; }
}
