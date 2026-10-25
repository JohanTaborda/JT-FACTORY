// Adaptador de salida: el aviso de vida a Healthchecks.io con un GET a HEALTHCHECK_URL (o a su
// /fail si la base no contesta). La URL identifica el chequeo, así que nunca se muestra en los
// errores ni en el registro. Sin URL no hace nada.
import type { AvisoVida } from '../../../ports/aviso-vida';

const ESPERA_MS = 10_000;

export function crearAvisoHealthchecks(url: string | undefined, pedir: typeof fetch = fetch): AvisoVida {
  return {
    async avisar(ok) {
      if (!url) return;
      let r: Response;
      try {
        r = await pedir(ok ? url : `${url}/fail`, { method: 'GET', signal: AbortSignal.timeout(ESPERA_MS) });
      } catch (e) {
        const motivo = e instanceof Error && e.name === 'TimeoutError' ? 'no respondió a tiempo' : 'no se pudo conectar';
        throw new Error(`Healthchecks: ${motivo}.`);
      }
      if (!r.ok) throw new Error(`Healthchecks respondió ${r.status}.`);
    },
  };
}
