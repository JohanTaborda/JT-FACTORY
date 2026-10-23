// Composición: conecta los adaptadores (SQLite, GitHub, Claude, WebSocket, Fastify y la consulta
// periódica) con los casos de uso. Es el único lugar que conoce a todos.
import { randomUUID } from 'node:crypto';
import { crearConsultas } from './application/consultar-metricas';
import { crearIniciarSesion } from './application/iniciar-sesion';
import { crearAsistente } from './application/ia/asistente';
import { crearMonitorClaude } from './application/ia/monitor-claude';
import { crearMonitorGithub } from './application/monitor-github';
import { crearProcesarEventoPr } from './application/procesar-evento-pr';
import { crearDespacharDecision } from './application/despachar-decision';
import { crearRevisarAlertas } from './application/revisar-alertas';
import { crearSincronizarGithub } from './application/sincronizar-github';
import { verificarHash } from './adapters/in/http/contrasena';
import { crearServidor } from './adapters/in/http/servidor';
import { iniciarScheduler } from './adapters/in/scheduler';
import { crearIaClaude } from './adapters/out/claude/claude';
import { crearGitGithub } from './adapters/out/github/github';
import { relojReal } from './adapters/out/reloj';
import { crearAlmacenSqlite } from './adapters/out/sqlite/almacen';
import { TiempoRealWs } from './adapters/out/ws/tiempo-real';
import { cargarConfig } from './config';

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
const { coordinadores } = config;
const deps = {
  almacen, publicador: tiempoReal, reloj: relojReal, alertas: config.alertas, nuevoId: randomUUID,
  coordinadorDe: (areaId: keyof typeof coordinadores) => coordinadores[areaId] ?? null,
};
const procesar = crearProcesarEventoPr(deps);
const monitor = crearMonitorGithub({ publicador: tiempoReal, tieneToken: !!config.GITHUB_TOKEN });

// Claude con el token del plan. Sin token, o con una ANTHROPIC_API_KEY en el entorno, no hay IA.
const ia = config.CLAUDE_CODE_OAUTH_TOKEN && !config.apiKeyAnthropic
  ? crearIaClaude({ token: config.CLAUDE_CODE_OAUTH_TOKEN, secreto: config.SESSION_SECRET, carpeta: config.carpetaClaude })
  : null;
const monitorClaude = crearMonitorClaude({
  almacen, publicador: tiempoReal, reloj: relojReal, alertas: config.alertas, ia, modelos: config.modelos,
  estado: monitor.estado, apiKey: config.apiKeyAnthropic, tokenFecha: config.CLAUDE_TOKEN_FECHA,
});
const revisarAlertas = crearRevisarAlertas(deps, monitor, monitorClaude);
const asistente = crearAsistente({
  ...deps, ia, modelos: config.modelos, promptBase: config.promptBase, personajes: config.personajesIA,
  monitor: monitorClaude, alCambiarAcceso: revisarAlertas,
});
asistente.alArrancar();
const adminHash = config.ADMIN_PASSWORD_HASH;

const { app } = crearServidor({
  consultas: crearConsultas({ almacen, reloj: relojReal, alertas: config.alertas, costos: config.costos, servidor: monitor.servidor }),
  despacharDecision: crearDespacharDecision(deps),
  iniciarSesion: crearIniciarSesion({ reloj: relojReal, verificar: (c) => verificarHash(c, adminHash) }),
  procesarEventoGithub: (e) => { procesar(e); },
  secretoSesion: config.SESSION_SECRET,
  secretoWebhook: config.GITHUB_WEBHOOK_SECRET,
  produccion: config.NODE_ENV === 'production',
  tiempoReal,
  ia: {
    ...asistente,
    verificarClaude: async () => {
      const servidor = await monitorClaude.verificar();
      revisarAlertas();
      return servidor;
    },
  },
  log: true,
});
const detener = config.GITHUB_TOKEN
  ? iniciarScheduler({
    sincronizar: crearSincronizarGithub({
      git: crearGitGithub(config.GITHUB_TOKEN, config.SESSION_SECRET), almacen, reloj: relojReal, procesar, monitor,
    }),
    revisarAlertas,
    avisar: (m) => app.log.warn(m),
  })
  : (app.log.warn('Falta GITHUB_TOKEN en apps/server/.env: no se consultará GitHub.'), iniciarScheduler({
    sincronizar: async () => ({ repos: 0, prs: 0, errores: [] }), revisarAlertas,
  }));

if (!config.GITHUB_WEBHOOK_SECRET) app.log.info('Webhook de GitHub desactivado hasta la fase 10 (falta GITHUB_WEBHOOK_SECRET).');

// La conexión con Claude se comprueba al arrancar solo si la última verificación tiene más de
// 12 horas (tsx watch reinicia con cada cambio y cada verificación es una llamada).
void monitorClaude.alArrancar()
  .then((llamo) => { if (llamo) app.log.info(`Claude: ${monitorClaude.servidor().claude}`); revisarAlertas(); })
  .catch((e) => app.log.warn(`Claude: no se pudo verificar la conexión (${e instanceof Error ? e.message : String(e)}).`));

const cerrar = async () => {
  detener();
  await app.close();
  almacen.cerrar();
  process.exit(0);
};
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);

await app.listen({ port: config.PORT, host: config.HOST });
