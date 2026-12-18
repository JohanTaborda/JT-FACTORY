// Avisos al celular: guarda las suscripciones (una por celular, en un ajuste) y, cuando nace una
// decisión que espera a Johan, la manda a todas. Las que el servicio da por vencidas se borran.
import type { Decision } from '@jt/shared';
import { avisoDe, debeAvisar } from '../domain/avisos';
import type { Almacen } from '../ports/almacen';
import type { PuertoAvisos, SuscripcionPush } from '../ports/avisos';
import type { Publicador } from '../ports/publicador';

export const AJUSTE_SUSCRIPCIONES = 'avisos.suscripciones';

export function crearAvisos({ almacen, puerto, log }: { almacen: Almacen; puerto: PuertoAvisos; log?: (m: string) => void }) {
  const leer = () => almacen.leerAjuste<SuscripcionPush[]>(AJUSTE_SUSCRIPCIONES) ?? [];
  const escribir = (lista: SuscripcionPush[]) => almacen.guardar({ ajustes: { [AJUSTE_SUSCRIPCIONES]: lista } });

  return {
    clavePublica: () => puerto.clavePublica(),
    suscribir(s: SuscripcionPush) {
      escribir([...leer().filter((x) => x.endpoint !== s.endpoint), s]);
    },
    quitar(endpoint: string) {
      escribir(leer().filter((x) => x.endpoint !== endpoint));
    },
    async alDecision(d: Decision) {
      if (!debeAvisar(d)) return;
      const aviso = avisoDe(d);
      const lista = leer();
      const resultados = await Promise.all(lista.map((s) => puerto.enviar(s, aviso)));
      const vencidas = new Set(lista.filter((_, i) => resultados[i] === 'vencida').map((s) => s.endpoint));
      if (resultados.includes('error')) log?.(`No se pudo enviar el aviso de ${d.id} a un celular.`);
      // Se relee: entre tanto pudo llegar una suscripción nueva.
      if (vencidas.size) escribir(leer().filter((s) => !vencidas.has(s.endpoint)));
    },
  };
}

export type Avisos = ReturnType<typeof crearAvisos>;

/**
 * Envuelve el publicador de tiempo real: todo sigue llegando a los navegadores y, cuando nace una
 * decisión, además se avisa al celular, sin esperar y sin que un fallo del aviso afecte lo demás.
 */
export function conAvisos(publicador: Publicador, avisos: Pick<Avisos, 'alDecision'>): Publicador {
  return {
    publicar(mensaje) {
      publicador.publicar(mensaje);
      if (mensaje.tipo === 'decision.nueva') {
        void avisos.alDecision(mensaje.decision).catch(() => {});
      }
    },
  };
}
