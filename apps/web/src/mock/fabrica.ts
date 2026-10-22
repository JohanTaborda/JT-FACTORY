// Datos de ejemplo de la Etapa A que imitan el trabajo real de la fábrica: corridas de los
// carriles, peticiones, pull requests de GitHub, issues de Sentry, hallazgos, decisiones de la
// bandeja y actividad. Las fechas son relativas a la hora real para que todo se vea reciente.
import type { Brief, CarrilId, Corrida, Decision, Hallazgo, IssueSentry, LineaActividad, Peticion, PullRequest, SemanaEntregas } from '@jt/shared';
import { fechaBogota, haceHoras, lunesDe, msDe } from '@jt/shared';
import { AREA_CARRIL, rutaBase } from '@/carriles';
import { armarBriefEjemplo } from './brief';

/** Una fecha de esta semana: hace `horas` horas, pero nunca antes del lunes. */
const estaSemana = (horas: number) => {
  const lunes = msDe(lunesDe(haceHoras(0))) + 3_600_000;
  return fechaBogota(Math.max(lunes, Date.now() - horas * 3_600_000));
};

const peticion = (id: string, texto: string, carrilId: CarrilId, horas: number, estado: Peticion['estado'], extra: Partial<Peticion> = {}): Peticion => ({
  id, texto, modo: extra.repo ? 'ajuste' : 'nuevo', archivos: [], carrilId, areaDestinoId: AREA_CARRIL[carrilId],
  estado, fecha: haceHoras(horas), ...extra,
});

/** Brief ya enviado con la ruta base más los pasos que Juan sumó. */
const briefEnviado = (carrilId: CarrilId, agregados: { pasoId: string; antesDe: string; motivo: string }[]): Brief => {
  const ruta: Brief['ruta'] = rutaBase(carrilId).map((p) => ({ pasoId: p.id, origen: 'base' as const }));
  for (const a of agregados) ruta.splice(ruta.findIndex((r) => r.pasoId === a.antesDe), 0, { pasoId: a.pasoId, origen: 'agregado', motivo: a.motivo });
  return { carrilId, areaId: AREA_CARRIL[carrilId], motivo: '', prompt: '', ruta, supuestos: [], preguntas: [], estado: 'enviado', version: 1 };
};

export const peticionesMock: Peticion[] = [
  peticion('pet-0129', 'Correo de bienvenida para clientes nuevos', 'campana', 52, 'en_curso'),
  peticion('pet-0131', 'Tendencias en apps de reservas', 'investigar', 96, 'terminada'),
  peticion('pet-0132', 'Qué piden los clientes en las reseñas de la competencia', 'investigar', 120, 'terminada'),
  peticion('pet-0133', 'Recordatorio de reservas por correo', 'ajuste', 100, 'en_curso', { repo: 'jtaborda/app-reservas' }),
  peticion('pet-0134', 'Lanzamiento del portal 2.5', 'campana', 6, 'en_curso'),
  peticion('pet-0135', 'Filtro por fecha en el panel de reportes', 'ajuste', 40, 'en_curso', { repo: 'jtaborda/panel-reportes' }),
  peticion('pet-0136', 'Exportar reportes a Excel', 'ajuste', 30, 'en_curso', {
    repo: 'jtaborda/panel-reportes',
    brief: briefEnviado('ajuste', [{ pasoId: 'aj-datos', antesDe: 'aj-impl', motivo: 'Guarda el historial de exportaciones en una tabla nueva.' }]),
  }),
  peticion('pet-0137', 'Onboarding en un paso', 'nueva_funcion', 28, 'en_curso', { repo: 'jtaborda/portal-clientes' }),
  peticion('pet-0138', 'Historial de pedidos en el portal', 'nueva_funcion', 3, 'en_curso', { repo: 'jtaborda/portal-clientes' }),
  peticion('pet-0140', 'Precios de la competencia en reservas', 'investigar', 3, 'recibida'),
  // El brief de ejemplo de Delta, con sus preguntas: la corrida #13 espera las respuestas.
  peticion('pet-0142', 'Necesito una página para Delta Airlines', 'nueva_funcion', 1, 'recibida', { brief: armarBriefEjemplo(false) }),
];

const corrida = (n: number, carrilId: CarrilId, peticionId: string, pasoActual: number, estado: Corrida['estado'], horas: number, tokens: number, extra: Partial<Corrida> = {}): Corrida => ({
  id: `c-${n}`, carrilId, peticionId, pasoActual, intentosPaso: 0, estado, tokens, inicio: haceHoras(horas), ...extra,
});

export const corridasMock: Corrida[] = [
  corrida(4, 'campana', 'pet-0129', 3, 'esperando_aprobacion', 50, 95_000),
  corrida(5, 'investigar', 'pet-0131', 1, 'terminada', 95, 120_000, { fin: estaSemana(80) }),
  corrida(6, 'investigar', 'pet-0132', 1, 'terminada', 118, 90_000, { fin: estaSemana(70) }),
  corrida(7, 'ajuste', 'pet-0133', 6, 'esperando_aprobacion', 98, 310_000, { repo: 'jtaborda/app-reservas', rama: 'factory/ajuste-7', prUrl: 'https://github.com/jtaborda/app-reservas/pull/28', ci: 'verde' }),
  corrida(8, 'campana', 'pet-0134', 1, 'en_curso', 5, 140_000),
  corrida(9, 'ajuste', 'pet-0135', 6, 'esperando_aprobacion', 38, 260_000, { repo: 'jtaborda/panel-reportes', rama: 'factory/ajuste-9', prUrl: 'https://github.com/jtaborda/panel-reportes/pull/31', ci: 'verde' }),
  corrida(10, 'ajuste', 'pet-0136', 2, 'esperando_aprobacion', 29, 380_000, { repo: 'jtaborda/panel-reportes', rama: 'factory/ajuste-10', intentosPaso: 3 }),
  corrida(11, 'nueva_funcion', 'pet-0137', 4, 'esperando_aprobacion', 27, 150_000, { repo: 'jtaborda/portal-clientes' }),
  corrida(12, 'nueva_funcion', 'pet-0138', 1, 'en_curso', 2.5, 60_000, { repo: 'jtaborda/portal-clientes', rama: 'factory/nueva-funcion-12' }),
  corrida(13, 'nueva_funcion', 'pet-0142', 0, 'esperando_aprobacion', 1, 15_000),
  corrida(14, 'investigar', 'pet-0140', 1, 'en_cola', 3, 0),
];

const pr = (numero: number, titulo: string, repo: string, estado: PullRequest['estado'], abierto: string, extra: Partial<PullRequest> = {}): PullRequest => ({
  numero, titulo, repo, url: `https://github.com/${repo}/pull/${numero}`, rama: `factory/pr-${numero}`, estado, ci: 'verde', abierto, ...extra,
});

export const prsMock: PullRequest[] = [
  pr(28, 'Recordatorio de reservas por correo', 'jtaborda/app-reservas', 'abierto', haceHoras(74), { corridaId: 'c-7', rama: 'factory/ajuste-7' }),
  pr(31, 'Filtro por fecha en el panel de reportes', 'jtaborda/panel-reportes', 'abierto', haceHoras(20), { corridaId: 'c-9', rama: 'factory/ajuste-9' }),
  pr(27, 'Cupones en el checkout', 'jtaborda/portal-clientes', 'fusionado', haceHoras(90), { fusionado: estaSemana(60) }),
  pr(29, 'Reintento de pagos fallidos', 'jtaborda/api-pagos', 'fusionado', haceHoras(50), { fusionado: estaSemana(30) }),
  pr(30, 'Sección de precios', 'jtaborda/landing-jt-factory', 'fusionado', haceHoras(26), { fusionado: estaSemana(8) }),
];

/** El issue de Sentry del checkout: la única fuente de sus usuarios afectados (contador, tarjeta y actividad). */
export const ISSUE_CHECKOUT: IssueSentry = {
  id: 'PORTAL-3F2', titulo: "TypeError: Cannot read properties of undefined (reading 'total')", repo: 'jtaborda/portal-clientes',
  usuarios24h: 37, eventos24h: 112, sobreUmbral: true, estado: 'abierto', hallazgoId: 'h-sentry-3f2', visto: haceHoras(0.3),
};

export const issuesMock: IssueSentry[] = [
  ISSUE_CHECKOUT,
  {
    id: 'RESERVAS-9C', titulo: 'Timeout al consultar disponibilidad', repo: 'jtaborda/app-reservas',
    usuarios24h: 3, eventos24h: 5, sobreUmbral: false, estado: 'abierto', visto: haceHoras(4),
  },
];

/** Hallazgos de ejemplo: uno de Sentry, uno de la revisión de código de Martín y uno por confirmar. */
export const hallazgosMock: Hallazgo[] = [
  {
    id: 'h-sentry-3f2', origen: 'sentry', severidad: 'critica',
    titulo: "TypeError: Cannot read properties of undefined (reading 'total')",
    detalle: 'El checkout falla cuando el carrito queda vacío después de aplicar un cupón. Es una regresión desde la versión 2.4.',
    repo: 'jtaborda/portal-clientes', archivo: 'src/checkout/Resumen.tsx', linea: 42,
    usuariosAfectados: ISSUE_CHECKOUT.usuarios24h, sentryIssueId: ISSUE_CHECKOUT.id, estado: 'nuevo', fecha: haceHoras(1.2),
  },
  {
    id: 'h-aud-sql', origen: 'auditoria', severidad: 'alta',
    titulo: 'Consulta SQL armada con el texto del usuario',
    detalle: 'El buscador de reservas concatena el texto de búsqueda en la consulta, lo que permite inyección SQL. Falta una prueba que lo cubra.',
    repo: 'jtaborda/app-reservas', archivo: 'src/api/reservas.ts', linea: 88,
    estado: 'nuevo', fecha: haceHoras(8),
  },
  {
    id: 'h-aud-fechas', origen: 'auditoria', severidad: 'media',
    titulo: 'Librería de fechas con una vulnerabilidad conocida',
    detalle: 'La versión instalada tiene un aviso de seguridad publicado. Martín confirma si el código usa la función afectada.',
    repo: 'jtaborda/panel-reportes', archivo: 'package.json',
    estado: 'por_confirmar', fecha: haceHoras(9),
  },
];

const decision = (d: Omit<Decision, 'estado'>): Decision => ({ ...d, estado: 'pendiente' });

/** Bandeja de ejemplo: un caso de cada tipo de la tabla "Qué llega". */
export const decisionesMock: Decision[] = [
  decision({
    id: 'd-hallazgo-3f2', tipo: 'hallazgo', titulo: "TypeError en el checkout: Cannot read properties of undefined (reading 'total')",
    contexto: `Sentry: regresión en el checkout del portal con ${ISSUE_CHECKOUT.usuarios24h} usuarios en 24 h. Martín la documentó con la traza.`,
    areaOrigenId: 'auditoria', hallazgoId: 'h-sentry-3f2', prioridad: 'urgente', creada: haceHoras(1.1),
    opciones: [
      { id: 'corregir', texto: 'Abrir corrección', accion: 'abrir_correccion' },
      { id: 'descartar', texto: 'Descartar', accion: 'descartar_hallazgo' },
    ],
  }),
  decision({
    id: 'd-pr-31', tipo: 'revisar_pr', titulo: 'Revisar el PR #31: Filtro por fecha en el panel de reportes',
    contexto: 'Luisa abrió el PR con el CI en verde. Ajuste en panel-reportes, corrida #9.',
    areaOrigenId: 'devsecops', corridaId: 'c-9', prUrl: 'https://github.com/jtaborda/panel-reportes/pull/31', prioridad: 'alta', creada: haceHoras(20),
    opciones: [
      { id: 'fusionar', texto: 'Fusionar', accion: 'aprobar_paso' },
      { id: 'cambios', texto: 'Pedir cambios', accion: 'pedir_cambios' },
      { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' },
    ],
  }),
  decision({
    id: 'd-alerta-pr-28', tipo: 'alerta', titulo: '1 PR lleva más de 2 días esperando',
    contexto: 'El más antiguo es jtaborda/app-reservas#28, con 3 días.',
    areaOrigenId: 'devsecops', prioridad: 'alta', creada: haceHoras(2),
    enlaces: [{ texto: 'jtaborda/app-reservas#28 · Recordatorio de reservas por correo · 3 días', url: 'https://github.com/jtaborda/app-reservas/pull/28' }],
    alerta: { clave: 'prs_estancados', condicion: 'https://github.com/jtaborda/app-reservas/pull/28' },
    opciones: [{ id: 'atender', texto: 'Ya la atendí', accion: 'atender' }, { id: 'archivar', texto: 'Archivar', accion: 'archivar' }],
  }),
  decision({
    id: 'd-reintentos-10', tipo: 'reintentos_agotados', titulo: 'La corrida #10 falló 3 veces en Diseño de datos',
    contexto: 'Exportar reportes a Excel: la migración de Andrés no pasa la prueba de reversión.',
    areaOrigenId: 'desarrollo', corridaId: 'c-10', prioridad: 'alta', creada: haceHoras(5),
    opciones: [
      { id: 'instruccion', texto: 'Dar otra instrucción', accion: 'pedir_cambios' },
      { id: 'cancelar', texto: 'Cancelar corrida', accion: 'cancelar_corrida' },
    ],
  }),
  decision({
    id: 'd-spec-11', tipo: 'aprobar_spec', titulo: 'Aprobar la spec: Onboarding en un paso',
    contexto: 'Tiffanni escribió 6 criterios Dado / Cuando / Entonces y Carolina el diseño. Corrida #11 en portal-clientes.',
    areaOrigenId: 'producto', corridaId: 'c-11', prioridad: 'alta', creada: haceHoras(22),
    opciones: [
      { id: 'aprobar', texto: 'Aprobar', accion: 'aprobar_paso' },
      { id: 'cambios', texto: 'Pedir cambios', accion: 'pedir_cambios' },
    ],
  }),
  decision({
    id: 'd-hallazgo-sql', tipo: 'hallazgo', titulo: 'Consulta SQL armada con el texto del usuario',
    contexto: 'Revisión de código de Martín en app-reservas: permite inyección SQL y no hay prueba que lo cubra.',
    areaOrigenId: 'auditoria', hallazgoId: 'h-aud-sql', prioridad: 'alta', creada: haceHoras(8),
    opciones: [
      { id: 'corregir', texto: 'Abrir corrección', accion: 'abrir_correccion' },
      { id: 'descartar', texto: 'Descartar', accion: 'descartar_hallazgo' },
    ],
  }),
  decision({
    id: 'd-preguntas-13', tipo: 'preguntas_brief', titulo: 'Juan tiene 3 preguntas sobre la página para Delta',
    contexto: 'La corrida #13 espera tus respuestas antes de pasar a Jimena.',
    areaOrigenId: 'gerencia', corridaId: 'c-13', prioridad: 'media', creada: haceHoras(1),
    opciones: [
      { id: 'responder', texto: 'Responder', accion: 'responder_brief' },
      { id: 'supuestos', texto: 'Seguir con supuestos', accion: 'seguir_con_supuestos' },
    ],
  }),
  decision({
    id: 'd-campana-4', tipo: 'aprobar_campana', titulo: 'Aprobar la campaña: Correo de bienvenida',
    contexto: 'Mariana propuso 3 correos y Emanuel revisó el costo: sale con el plan de correo actual, sin gasto extra.',
    areaOrigenId: 'revops', corridaId: 'c-4', prioridad: 'media', creada: haceHoras(26),
    opciones: [
      { id: 'aprobar', texto: 'Aprobar', accion: 'aprobar_paso' },
      { id: 'cambios', texto: 'Pedir cambios', accion: 'pedir_cambios' },
    ],
  }),
];

/**
 * Quién espera cada decisión: muestra el ícono de espera sobre la cabeza mientras está
 * pendiente (sección "En la oficina" de la bandeja).
 */
export const ESPERAS: Record<string, { persona: string; corridaId?: string; ahora: string }> = {
  'd-hallazgo-3f2': { persona: 'martin', ahora: 'espera tu decisión sobre el hallazgo PORTAL-3F2' },
  'd-pr-31': { persona: 'luisa', corridaId: 'c-9', ahora: 'espera que fusiones el PR #31 del paso DevSecOps · corrida #9' },
  'd-reintentos-10': { persona: 'andres', corridaId: 'c-10', ahora: 'espera tu instrucción: la migración falló 3 veces en el paso Desarrollo · corrida #10' },
  'd-spec-11': { persona: 'tiffanni', corridaId: 'c-11', ahora: 'espera tu aprobación de la spec del paso Producto y Diseño · corrida #11' },
  'd-preguntas-13': { persona: 'juan', corridaId: 'c-13', ahora: 'espera tus respuestas al brief de Delta · corrida #13' },
};

/** Semanas anteriores para "Ritmo de entregas" (la semana actual sale de los PRs fusionados). */
export function ritmoMock(): SemanaEntregas[] {
  const lunes = msDe(lunesDe(haceHoras(0)));
  const datos: [number, number][] = [[2, 31], [3, 29], [1, 34], [4, 27], [3, 24], [5, 26], [4, 22]];
  return datos.map(([fusionados, cicloHoras], i) => ({
    inicio: fechaBogota(lunes - (datos.length - i) * 7 * 86_400_000).slice(0, 10), fusionados, cicloHoras,
  }));
}

/** Tiempo de ciclo de esta semana (petición a PR listo, en horas). */
export const CICLO_SEMANA_HORAS = 21;

export const actividadMock = (): LineaActividad[] => [
  { id: 'a2', fecha: haceHoras(8), areaId: 'auditoria', texto: 'Hallazgo nuevo: consulta SQL armada con el texto del usuario en app-reservas.', etiqueta: 'IMPORTANTE' },
  { id: 'a3', fecha: haceHoras(8), areaId: 'devsecops', texto: 'PR #30 fusionado («Sección de precios»): ya está en producción.' },
  { id: 'a4', fecha: haceHoras(5), areaId: 'desarrollo', texto: 'La corrida #10 falló 3 veces en Diseño de datos: llegó a tu bandeja.', etiqueta: 'IMPORTANTE' },
  { id: 'a5', fecha: haceHoras(3), areaId: 'gerencia', texto: 'Corrida #12 iniciada: «Historial de pedidos en el portal» (Nueva función). Juan armó el brief.' },
  { id: 'a6', fecha: haceHoras(2), areaId: 'gerencia', texto: 'Juan subió en la bandeja el PR #28: lleva 3 días sin revisar.', etiqueta: 'DECISIÓN' },
  { id: 'a7', fecha: haceHoras(1.2), areaId: 'auditoria', texto: `Sentry: error nuevo en el checkout del portal de clientes (${ISSUE_CHECKOUT.id}, ${ISSUE_CHECKOUT.usuarios24h} usuarios en 24 h).`, etiqueta: 'CRÍTICO' },
  { id: 'a8', fecha: haceHoras(1), areaId: 'gerencia', texto: 'Juan dejó 3 preguntas sobre la página para Delta; la corrida #13 espera.', etiqueta: 'DECISIÓN' },
];
