// Composición: conecta los adaptadores (SQLite, GitHub, Claude, WebSocket, Fastify, el puerto de
// webhooks, los respaldos, Healthchecks y las tareas periódicas) con los casos de uso. Es el único
// lugar que conoce a todos.
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crearCarriles } from './application/carriles/carriles';
import { crearAuditoria } from './application/auditoria';
import { perfilDeTrabajo, sistemaDePaso } from './domain/carriles/brief';
import { crearProyectos } from './application/proyectos';
import { AJUSTE_LOCALES, crearConsultas, estadoContadores } from './application/consultar-metricas';
import { crearIniciarSesion } from './application/iniciar-sesion';
import { crearAsistente } from './application/ia/asistente';
import { crearMonitorClaude } from './application/ia/monitor-claude';
import { crearMonitorGithub } from './application/monitor-github';
import { crearProcesarEventoPr, type ProcesarEventoPr } from './application/procesar-evento-pr';
import { crearContenedorDocker, crearVistaPreviaDocker } from './adapters/out/docker/docker';
import { crearPrsGithub } from './adapters/out/github/prs';
import { crearStitch } from './adapters/out/stitch/stitch';
import { crearArchivosCorrida } from './adapters/out/archivos/disco';
import { crearAdjuntos } from './adapters/out/archivos/adjuntos';
import { crearImportadorZip } from './adapters/out/archivos/zip';
import type { PullRequest } from '@jt/shared';
import { crearDespacharDecision } from './application/despachar-decision';
import { crearRespaldarBase } from './application/respaldar-base';
import { crearRevisarAlertas } from './application/revisar-alertas';
import { crearSalud } from './application/salud';
import { crearRecibirAvisoGithub, crearSeguimientoRepos } from './application/seguimiento-repos';
import { crearSincronizarGithub } from './application/sincronizar-github';
import { verificarHash } from './adapters/in/http/contrasena';
import { crearServidor } from './adapters/in/http/servidor';
import { iniciarScheduler, iniciarTareasServidor } from './adapters/in/scheduler';
import { crearServidorWebhooks, escucharWebhooks } from './adapters/in/webhooks/servidor';
import { crearIaClaude } from './adapters/out/claude/claude';
import { crearGitGithub } from './adapters/out/github/github';
import { crearAvisoHealthchecks } from './adapters/out/healthchecks/healthchecks';
import { relojReal } from './adapters/out/reloj';
import { crearRespaldosEnCarpeta } from './adapters/out/respaldos/carpeta';
import { crearAlmacenSqlite } from './adapters/out/sqlite/almacen';
import { crearCopiasGit } from './adapters/out/copias/git';
import { TiempoRealWs } from './adapters/out/ws/tiempo-real';
import { cargarConfig } from './config';
import { conAvisos, crearAvisos } from './application/avisos';
import { crearPuertoAvisos } from './adapters/out/avisos/web-push';

let config;
try {
  config = cargarConfig();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}

if (config.apiKeyAnthropic) {
  console.warn('Aviso: ANTHROPIC_API_KEY está definida y tendría prioridad sobre el token del plan. La IA queda desactivada hasta que la quites del entorno.');
}

const almacen = crearAlmacenSqlite(config.DATABASE_PATH);
const tiempoReal = new TiempoRealWs();
// Avisos al celular: lo que nace como decisión y espera a Johan también le llega al teléfono.
const avisos = crearAvisos({ almacen, puerto: crearPuertoAvisos({ almacen, contacto: config.AVISOS_CONTACTO }), log: (m) => console.warn(m) });
const publicador = conAvisos(tiempoReal, avisos);
const { coordinadores } = config;
const deps = {
  almacen, publicador, reloj: relojReal, alertas: config.alertas, nuevoId: randomUUID,
  coordinadorDe: (areaId: keyof typeof coordinadores) => coordinadores[areaId] ?? null,
};
// Cada cambio de PR pasa por el motor y, después, por los carriles (el PR de una corrida la cierra).
const procesarMotor = crearProcesarEventoPr(deps);
let alCambiarPrs: (prs: PullRequest[]) => void = () => {};
const procesar: ProcesarEventoPr = (evento, opciones) => {
  const cambios = procesarMotor(evento, opciones);
  if (cambios.prs.length) alCambiarPrs(cambios.prs);
  return cambios;
};
// Los repositorios que se siguen (GITHUB_REPOS limita los que ve el token); los webhooks de los demás se ignoran.
const seguimiento = crearSeguimientoRepos(deps);
const recibirAviso = crearRecibirAvisoGithub({ procesar, seguimiento });
const monitor = crearMonitorGithub({ publicador, tieneToken: !!config.GITHUB_TOKEN });

// Claude con el token del plan. Sin token, o con una ANTHROPIC_API_KEY en el entorno, no hay IA.
const ia = config.CLAUDE_CODE_OAUTH_TOKEN && !config.apiKeyAnthropic
  ? crearIaClaude({ token: config.CLAUDE_CODE_OAUTH_TOKEN, secreto: config.SESSION_SECRET, carpeta: config.carpetaClaude })
  : null;
const monitorClaude = crearMonitorClaude({
  almacen, publicador, reloj: relojReal, alertas: config.alertas, ia, modelos: config.modelos,
  estado: monitor.estado, apiKey: config.apiKeyAnthropic, tokenFecha: config.CLAUDE_TOKEN_FECHA,
});
const revisarAlertas = crearRevisarAlertas(deps, monitor, monitorClaude);
const asistente = crearAsistente({
  ...deps, ia, modelos: config.modelos, promptBase: config.promptBase, personajes: config.personajesIA,
  monitor: monitorClaude, alCambiarAcceso: revisarAlertas,
});
asistente.alArrancar();

const sincronizarGithub = config.GITHUB_TOKEN
  ? crearSincronizarGithub({
    git: crearGitGithub(config.GITHUB_TOKEN, config.SESSION_SECRET), almacen, reloj: relojReal, procesar, monitor,
    seguimiento, lista: config.GITHUB_REPOS,
  })
  : null;

// Carriles (fase 11): la cola, las copias de trabajo en CORRIDAS_DIR, el brief de Juan, los pasos
// de las áreas con Docker y el PR con el token de los agentes.
mkdirSync(config.carpetaSinRepo, { recursive: true });
const copias = config.CORRIDAS_DIR
  ? crearCopiasGit({
    dir: config.CORRIDAS_DIR, token: config.GITHUB_TOKEN, tokenEscritura: config.GITHUB_TOKEN_AGENTES || undefined,
    rutaLocal: (repo) => almacen.leerAjuste<Record<string, string>>(AJUSTE_LOCALES)?.[repo] ?? null,
  })
  : null;
// Pantalla de Proyectos de Gerencia (fase 11, parte 4): una vista previa a la vez, en Docker, con
// el modo de ejemplo del proyecto y sin tokens. Al arrancar se borra la que haya quedado de antes.
const proyectos = crearProyectos({ ...deps, copias, vista: crearVistaPreviaDocker(), puerto: config.VISTA_PREVIA_PUERTO });
void proyectos.limpiar();
const contenedor = crearContenedorDocker();
const carriles = crearCarriles({
  ...deps, ia, monitor: monitorClaude, modelos: config.modelos, personajes: config.personajesIA, carriles: config.carriles,
  copias,
  contenedor,
  prs: config.GITHUB_TOKEN_AGENTES ? crearPrsGithub(config.GITHUB_TOKEN_AGENTES) : null,
  stitch: config.STITCH_API_KEY ? crearStitch({ clave: config.STITCH_API_KEY }) : null,
  archivos: crearArchivosCorrida(config.carpetaCorridas),
  adjuntos: crearAdjuntos(join(config.carpetaCorridas, 'adjuntos')),
  importador: crearImportadorZip(),
  promptTrabajo: config.promptTrabajo, instruccionesBrief: config.instruccionesBrief, instruccionesPasos: config.instruccionesPasos,
  carpetaSinRepo: config.carpetaSinRepo,
  alCambiarAcceso: revisarAlertas,
  sincronizar: () => { void sincronizarGithub?.().catch(() => {}); },
  procesarPr: (pr) => procesar({ tipo: 'pr', pr }),
  antesDeLimpiar: (corridaId) => proyectos.alLimpiarCorrida(corridaId),
});
alCambiarPrs = (prs) => carriles.alCambiarPrs(prs);
carriles.retomar();
// Cada minuto se revisa la cola: el plan se renueva el lunes, vuelve el token o termina una corrida.
const bombeo = setInterval(() => carriles.bombear(), 60_000);
// Carpetas locales: si Johan ya fusionó (o borró) la rama que entregó una corrida.
void carriles.revisarRamasLocales().catch(() => {});
const ramasLocales = setInterval(() => void carriles.revisarRamasLocales().catch(() => {}), 5 * 60_000);
// Auditoría (fase 13): la revisión semanal de Martín. Cada hora mira si pasaron los días del
// intervalo desde la última revisión completa; comparte con las corridas los 2 lugares de trabajo.
const martin = config.personajesIA.martin;
const auditoria = crearAuditoria({
  ...deps, copias, contenedor, config: config.auditoria, modelo: config.modelos.usos.auditoria,
  sistema: sistemaDePaso({ base: config.promptTrabajo, nombre: martin?.nombre ?? 'Martín', cargo: martin?.cargo ?? 'Coordinador de Auditoría', trabajo: perfilDeTrabajo(martin?.perfil ?? ''), instrucciones: config.instruccionesPasos.auditoria ?? '' }),
  llamar: carriles.llamar, hito: carriles.hito, ponerOcupado: carriles.ponerOcupado, lugares: carriles.lugares, repos: carriles.repos,
  planEnPausa: () => estadoContadores(almacen, relojReal.ahora(), config.alertas).consumo.carrilesEnPausa,
  iaNoDisponible: () => {
    const d = monitorClaude.disponible();
    if (!d.ok) return d.motivo;
    return monitorClaude.acceso()?.estado === 'invalido' ? 'Claude rechaza el token del plan.' : null;
  },
});
const revisionAuditoria = () => void auditoria.revisarSiToca().catch((e) => app.log.warn(`Auditoría: ${e instanceof Error ? e.message : String(e)}`));
// La primera comprobación, un minuto después de arrancar (deja terminar la verificación de Claude).
const auditoriaInicial = setTimeout(revisionAuditoria, 60_000);
const auditoriaCadaHora = setInterval(revisionAuditoria, 60 * 60_000);
const adminHash = config.ADMIN_PASSWORD_HASH;
const salud = crearSalud({ almacen, version: config.version });
const carpetaWeb = config.carpetaWeb && existsSync(config.carpetaWeb) ? config.carpetaWeb : undefined;

const { app } = crearServidor({
  consultas: crearConsultas({ almacen, reloj: relojReal, alertas: config.alertas, costos: config.costos, servidor: monitor.servidor, ahora: carriles.ahora }),
  despacharDecision: crearDespacharDecision({ ...deps, acciones: carriles.acciones }),
  iniciarSesion: crearIniciarSesion({ reloj: relojReal, verificar: (c) => verificarHash(c, adminHash) }),
  procesarEventoGithub: recibirAviso,
  secretoSesion: config.SESSION_SECRET,
  secretoWebhook: config.GITHUB_WEBHOOK_SECRET,
  produccion: config.NODE_ENV === 'production',
  tiempoReal,
  avisos,
  salud,
  carpetaWeb,
  ia: {
    ...asistente,
    verificarClaude: async () => {
      const servidor = await monitorClaude.verificar();
      revisarAlertas();
      return servidor;
    },
  },
  carriles,
  proyectos,
  auditoria: { iniciar: auditoria.iniciar, corregirHallazgo: carriles.corregirHallazgo, descartarHallazgo: carriles.descartarHallazgo },
  log: true,
});
const detener = sincronizarGithub
  ? iniciarScheduler({
    sincronizar: sincronizarGithub,
    revisarAlertas,
    avisar: (m) => app.log.warn(m),
  })
  : (app.log.warn('Falta GITHUB_TOKEN en el .env del servidor: no se consultará GitHub.'), iniciarScheduler({
    sincronizar: async () => ({ repos: 0, prs: 0, errores: [] }), revisarAlertas,
  }));

if (config.GITHUB_REPOS.length) app.log.info(`GITHUB_REPOS: la fábrica solo sigue ${config.GITHUB_REPOS.join(', ')}.`);
if (!config.GITHUB_WEBHOOK_SECRET) app.log.warn('Webhook de GitHub desactivado: falta GITHUB_WEBHOOK_SECRET.');
if (config.carpetaWeb && !carpetaWeb) app.log.error(`No está la web compilada en ${config.carpetaWeb}: ejecuta pnpm build.`);

// Puerto aparte, solo con los webhooks: es el único al que llega Tailscale Funnel desde internet.
const webhooks = crearServidorWebhooks({ secretoGithub: config.GITHUB_WEBHOOK_SECRET, procesarEventoGithub: recibirAviso, log: true });

// Respaldo nocturno de la base (3:00 de Bogotá) y aviso de vida a Healthchecks.io cada 5 minutos.
const respaldar = crearRespaldarBase(
  { ...deps, respaldos: crearRespaldosEnCarpeta({ dir: config.DIR_RESPALDOS, respaldar: almacen.respaldar }) },
  revisarAlertas,
);
const detenerTareas = iniciarTareasServidor({
  respaldar,
  avisoVida: config.HEALTHCHECK_URL ? crearAvisoHealthchecks(config.HEALTHCHECK_URL) : null,
  salud,
  avisar: (m) => app.log.warn(m),
});
if (!config.HEALTHCHECK_URL) app.log.info('Aviso de vida desactivado (falta HEALTHCHECK_URL).');
if (!config.CORRIDAS_DIR) app.log.warn('Falta CORRIDAS_DIR en el .env: los pedidos con repositorio no se aceptan.');
if (!config.STITCH_API_KEY) app.log.warn('Falta STITCH_API_KEY en el .env: el diseño de Carolina va solo en texto, sin pantallas de Stitch.');
if (!config.GITHUB_TOKEN_AGENTES) app.log.warn('Falta GITHUB_TOKEN_AGENTES en el .env: las corridas se detienen antes de abrir el PR.');

// La conexión con Claude se comprueba al arrancar solo si la última verificación tiene más de
// 12 horas (tsx watch reinicia con cada cambio y cada verificación es una llamada).
void monitorClaude.alArrancar()
  .then((llamo) => { if (llamo) app.log.info(`Claude: ${monitorClaude.servidor().claude}`); revisarAlertas(); })
  .catch((e) => app.log.warn(`Claude: no se pudo verificar la conexión (${e instanceof Error ? e.message : String(e)}).`));

const cerrar = async () => {
  clearInterval(bombeo);
  clearInterval(ramasLocales);
  clearTimeout(auditoriaInicial);
  clearInterval(auditoriaCadaHora);
  detener();
  detenerTareas();
  await proyectos.limpiar();
  await Promise.all([app.close(), webhooks.close()]);
  almacen.cerrar();
  process.exit(0);
};
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);

await app.listen({ port: config.PORT, host: config.HOST });
try {
  await escucharWebhooks(webhooks, {
    puerto: config.PUERTO_WEBHOOKS, host: config.HOST, produccion: config.NODE_ENV === 'production', avisar: (m) => app.log.warn(m),
  });
} catch (e) {
  // En producción, sin el puerto de webhooks la fábrica se detiene: systemd y Healthchecks lo notan.
  app.log.error(e instanceof Error ? e.message : String(e));
  detener();
  detenerTareas();
  await app.close();
  almacen.cerrar();
  process.exit(1);
}
