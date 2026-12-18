// Adaptador de Stitch (Google): habla con su MCP oficial por HTTP (JSON-RPC, sin sesión) con la clave
// de STITCH_API_KEY. La fábrica solo crea el proyecto de la corrida y descarga las imágenes; las
// pantallas las genera Carolina con sus herramientas durante su paso. La clave nunca sale en errores.
import type { PuertoStitch } from '../../../ports/stitch';

export const URL_STITCH = 'https://stitch.googleapis.com/mcp';
const LIMITE_MS = 120_000;

/** La primera URL de captura (screenshot.downloadUrl) dentro de una respuesta de Stitch. */
export function urlDeCaptura(v: unknown): string | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const captura = o.screenshot as Record<string, unknown> | undefined;
  if (captura && typeof captura.downloadUrl === 'string') return captura.downloadUrl;
  for (const hijo of Object.values(o)) {
    const u = urlDeCaptura(hijo);
    if (u) return u;
  }
  return null;
}

/** El contenido de una respuesta de tools/call: structuredContent o el JSON de su texto. */
export function contenidoDe(resultado: { structuredContent?: unknown; content?: { type: string; text?: string }[] }): unknown {
  if (resultado.structuredContent) return resultado.structuredContent;
  const texto = resultado.content?.find((c) => c.type === 'text')?.text;
  if (!texto) return null;
  try { return JSON.parse(texto); } catch { return texto; }
}

/** Una descarga de Stitch llega en JSON con la imagen en base64 (dataString), o como la imagen misma. */
export function bytesDeDescarga(tipo: string | null, cuerpo: Uint8Array): Uint8Array {
  if (!tipo?.includes('json')) return cuerpo;
  const j = JSON.parse(new TextDecoder().decode(cuerpo)) as { dataString?: string };
  if (!j.dataString) throw new Error('Stitch no devolvió la imagen de la pantalla.');
  return new Uint8Array(Buffer.from(j.dataString, 'base64'));
}

export function crearStitch({ clave, url = URL_STITCH }: { clave: string; url?: string }): PuertoStitch {
  const encabezados = { 'X-Goog-Api-Key': clave };
  const ocultar = (t: string) => t.split(clave).join('[clave]');
  let id = 0;

  async function llamar(herramienta: string, argumentos: Record<string, unknown>): Promise<unknown> {
    const r = await fetch(url, {
      method: 'POST', signal: AbortSignal.timeout(LIMITE_MS),
      headers: { ...encabezados, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: herramienta, arguments: argumentos } }),
    });
    const texto = await r.text();
    if (!r.ok) throw new Error(`Stitch respondió ${r.status}: ${ocultar(texto).slice(0, 200)}`);
    const json = texto.trim().startsWith('{') ? texto : texto.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).pop() ?? '{}';
    const m = JSON.parse(json) as { result?: { isError?: boolean; structuredContent?: unknown; content?: { type: string; text?: string }[] }; error?: { message?: string } };
    if (m.error) throw new Error(`Stitch: ${ocultar(m.error.message ?? 'error')}`);
    if (!m.result) throw new Error('Stitch no devolvió resultado.');
    const contenido = contenidoDe(m.result);
    if (m.result.isError) throw new Error(`Stitch: ${ocultar(String(typeof contenido === 'string' ? contenido : JSON.stringify(contenido))).slice(0, 200)}`);
    return contenido;
  }

  return {
    mcp: { url, encabezados },

    async crearProyecto(titulo) {
      const r = (await llamar('create_project', { title: titulo })) as { name?: string } | null;
      if (!r?.name?.startsWith('projects/')) throw new Error('Stitch no devolvió el proyecto creado.');
      return r.name;
    },

    async imagenDePantalla(pantalla) {
      const descarga = urlDeCaptura(await llamar('get_screen', { name: pantalla }));
      if (!descarga) throw new Error(`La pantalla ${pantalla} no tiene captura en Stitch.`);
      const r = await fetch(descarga, { headers: encabezados, redirect: 'follow', signal: AbortSignal.timeout(LIMITE_MS) });
      if (!r.ok) throw new Error(`Stitch no dejó descargar la captura (${r.status}).`);
      return bytesDeDescarga(r.headers.get('content-type'), new Uint8Array(await r.arrayBuffer()));
    },
  };
}
