// Rutas de los carriles: los repositorios para elegir en "Pedirle algo", recibir una petición, las
// acciones del brief de Juan (responder, seguir con los supuestos o enviar el brief revisado), las
// imágenes del diseño de Carolina y los adjuntos del pedido (se suben antes, uno por uno, en crudo).
// Todas exigen la sesión (lo revisa el servidor).
import type { FastifyInstance } from 'fastify';
import { esquemaAccionBrief, esquemaPeticion, type ArchivoAdjunto, type CuerpoAccionBrief, type Corrida, type Peticion } from '@jt/shared';
import { ErrorCarriles, type PedidoOficina } from '../../../application/carriles/carriles';

export interface RutasCarriles {
  repos(): string[];
  recibir(pedido: PedidoOficina): { peticion: Peticion; corrida: Corrida };
  accionBrief(peticionId: string, accion: CuerpoAccionBrief): Peticion;
  /** Una imagen del diseño de Carolina (pantalla-<n>.png); null si no existe. */
  pantalla(corridaId: string, archivo: string): Promise<Uint8Array | null>;
  /** Un adjunto subido antes del pedido; ErrorCarriles si no se acepta. */
  subirAdjunto(nombre: string, datos: Uint8Array): Promise<ArchivoAdjunto & { id: string }>;
  /** Los adjuntos del pedido por su id, revisados. */
  adjuntosDelPedido(ids: string[]): Promise<ArchivoAdjunto[]>;
  /** El ZIP del proyecto, subido antes del pedido; ErrorCarriles si no sirve. */
  subirZip(nombre: string, datos: Uint8Array): Promise<ArchivoAdjunto & { id: string }>;
  /** El ZIP del pedido por su id. */
  zipDelPedido(id: string): Promise<ArchivoAdjunto>;
  /** Las carpetas locales registradas. */
  carpetasLocales(): { repo: string; ruta: string }[];
  /** Registra una carpeta del PC; ErrorCarriles si no sirve. */
  agregarCarpetaLocal(ruta: string): Promise<{ repo: string; ruta: string }>;
}

const PANTALLA = /^pantalla-\d{1,2}\.png$/;
const CORRIDA = /^c-\d{1,6}$/;
/** 10 MB por adjunto, más un byte para distinguir "justo 10 MB" de "más de 10 MB". */
const MAX_ADJUNTO = 10 * 1024 * 1024 + 1;
/** 100 MB por ZIP, más un byte. */
const MAX_ZIP = 100 * 1024 * 1024 + 1;

/** El nombre del archivo, que llega en x-nombre codificado como URI. */
function nombreDe(cabecera: unknown) {
  try {
    return decodeURIComponent(String(cabecera ?? '')).trim();
  } catch {
    return '';
  }
}

/** Qué está mal en la petición, dicho para Johan: el campo que falló, no siempre el texto. */
function errorDePeticion(issues: { path: PropertyKey[]; message: string }[], cuerpo: unknown): string {
  const campo = String(issues[0]?.path[0] ?? 'texto');
  const valor = (cuerpo as Record<string, unknown> | null)?.[campo];
  if (campo === 'carrilId') return `La oficina no reconoce el carril «${String(valor).slice(0, 40)}».`;
  if (campo === 'repo') return 'El repositorio va como dueño/nombre (o una carpeta local registrada).';
  if (campo === 'modo') return 'El pedido no dice si es algo nuevo o un ajuste.';
  return 'Escribe qué necesitas (hasta 4000 caracteres).';
}

export function registrarRutasCarriles(api: FastifyInstance, carriles: RutasCarriles) {
  api.get('/api/repos', async () => ({ repos: carriles.repos() }));

  // Carpetas locales: la ruta de un repositorio del PC de Johan (raíz con .git y develop).
  api.get('/api/carpetas-locales', async () => ({ carpetas: carriles.carpetasLocales() }));
  api.post('/api/carpetas-locales', async (req, reply) => {
    const ruta = (req.body as { ruta?: unknown } | null)?.ruta;
    if (typeof ruta !== 'string' || !ruta.trim() || ruta.length > 400) return reply.code(400).send({ error: 'Escribe la ruta completa de la carpeta.' });
    try {
      return reply.code(201).send({ carpeta: await carriles.agregarCarpetaLocal(ruta) });
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });

  api.get<{ Params: { id: string; archivo: string } }>('/api/corridas/:id/pantallas/:archivo', async (req, reply) => {
    const { id, archivo } = req.params;
    if (!CORRIDA.test(id) || !PANTALLA.test(archivo)) return reply.code(404).send({ error: 'No existe esa pantalla.' });
    const datos = await carriles.pantalla(id, archivo);
    if (!datos) return reply.code(404).send({ error: 'No existe esa pantalla.' });
    return reply.header('content-type', 'image/png').header('cache-control', 'private, max-age=3600').send(Buffer.from(datos));
  });

  // El adjunto llega crudo (application/octet-stream), con su nombre en x-nombre (codificado como URI).
  api.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: MAX_ADJUNTO }, (_req, cuerpo, listo) => listo(null, cuerpo));
  api.post('/api/adjuntos', {
    bodyLimit: MAX_ADJUNTO,
    errorHandler: (e, _req, reply) => {
      if ((e as { code?: string }).code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.code(413).send({ error: 'El archivo pesa más de 10 MB, el máximo por adjunto.' });
      return reply.code((e as { statusCode?: number }).statusCode ?? 500).send({ error: 'No se pudo recibir el adjunto.' });
    },
  }, async (req, reply) => {
    let nombre = '';
    try {
      nombre = decodeURIComponent(String(req.headers['x-nombre'] ?? '')).trim();
    } catch {
      nombre = '';
    }
    if (!nombre || nombre.length > 255 || !Buffer.isBuffer(req.body)) return reply.code(400).send({ error: 'Falta el archivo o su nombre.' });
    try {
      return reply.code(201).send({ adjunto: await carriles.subirAdjunto(nombre, new Uint8Array(req.body)) });
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });

  // El ZIP del proyecto llega igual que un adjunto, pero hasta 100 MB.
  api.post('/api/zip', {
    bodyLimit: MAX_ZIP,
    errorHandler: (e, _req, reply) => {
      if ((e as { code?: string }).code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.code(413).send({ error: 'El ZIP pesa más de 100 MB, el máximo.' });
      return reply.code((e as { statusCode?: number }).statusCode ?? 500).send({ error: 'No se pudo recibir el ZIP.' });
    },
  }, async (req, reply) => {
    const nombre = nombreDe(req.headers['x-nombre']);
    if (!nombre || nombre.length > 255 || !Buffer.isBuffer(req.body)) return reply.code(400).send({ error: 'Falta el ZIP o su nombre.' });
    try {
      return reply.code(201).send({ zip: await carriles.subirZip(nombre, new Uint8Array(req.body)) });
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });

  api.post('/api/peticiones', async (req, reply) => {
    const cuerpo = esquemaPeticion.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: errorDePeticion(cuerpo.error.issues, req.body) });
    try {
      const { adjuntos: ids, zip: idZip, ...pedido } = cuerpo.data;
      const archivos = ids?.length ? await carriles.adjuntosDelPedido(ids) : [];
      const zip = idZip ? await carriles.zipDelPedido(idZip) : undefined;
      return reply.code(201).send(carriles.recibir({ ...pedido, ...(archivos.length ? { archivos } : {}), ...(zip ? { zip } : {}) }));
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });

  api.post<{ Params: { id: string } }>('/api/peticiones/:id/brief', async (req, reply) => {
    const cuerpo = esquemaAccionBrief.safeParse(req.body);
    if (!cuerpo.success) return reply.code(400).send({ error: 'La acción del brief no es válida.' });
    try {
      return { peticion: carriles.accionBrief(req.params.id, cuerpo.data) };
    } catch (e) {
      if (e instanceof ErrorCarriles) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  });
}
