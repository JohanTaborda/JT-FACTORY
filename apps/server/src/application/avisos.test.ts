import { describe, expect, it } from 'vitest';
import type { MensajeMundo } from '@jt/shared';
import { AlmacenMemoria, PuertoAvisosFalso } from '../../test/dobles';
import { decision } from '../../test/datos';
import { conAvisos, crearAvisos, AJUSTE_SUSCRIPCIONES } from './avisos';

const sus = (n: number) => ({ endpoint: `https://push.apple.com/s${n}`, keys: { p256dh: `p${n}`, auth: `a${n}` } });

function armar() {
  const almacen = new AlmacenMemoria();
  const puerto = new PuertoAvisosFalso();
  const avisos = crearAvisos({ almacen, puerto });
  return { almacen, puerto, avisos };
}

describe('avisos al celular', () => {
  it('un PR para revisar llega a todas las suscripciones', async () => {
    const { puerto, avisos } = armar();
    avisos.suscribir(sus(1));
    avisos.suscribir(sus(2));
    await avisos.alDecision(decision({ id: 'd-9', tipo: 'revisar_pr' }));
    expect(puerto.enviados.map((e) => [e.endpoint, e.aviso.decisionId])).toEqual([[sus(1).endpoint, 'd-9'], [sus(2).endpoint, 'd-9']]);
  });

  it('borra la suscripción vencida y conserva la que falló por otra cosa', async () => {
    const { almacen, puerto, avisos } = armar();
    avisos.suscribir(sus(1));
    avisos.suscribir(sus(2));
    puerto.respuestas = { [sus(1).endpoint]: 'vencida', [sus(2).endpoint]: 'error' };
    await avisos.alDecision(decision({ tipo: 'revisar_pr' }));
    expect(almacen.leerAjuste<{ endpoint: string }[]>(AJUSTE_SUSCRIPCIONES)!.map((s) => s.endpoint)).toEqual([sus(2).endpoint]);
  });

  it('una propuesta no avisa', async () => {
    const { puerto, avisos } = armar();
    avisos.suscribir(sus(1));
    await avisos.alDecision(decision({ tipo: 'propuesta' }));
    expect(puerto.enviados).toEqual([]);
  });

  it('suscribirse dos veces desde el mismo celular deja una sola, y quitar la borra', () => {
    const { almacen, avisos } = armar();
    avisos.suscribir(sus(1));
    avisos.suscribir({ ...sus(1), keys: { p256dh: 'nueva', auth: 'nueva' } });
    expect(almacen.leerAjuste<unknown[]>(AJUSTE_SUSCRIPCIONES)).toEqual([{ ...sus(1), keys: { p256dh: 'nueva', auth: 'nueva' } }]);
    avisos.quitar(sus(1).endpoint);
    expect(almacen.leerAjuste<unknown[]>(AJUSTE_SUSCRIPCIONES)).toEqual([]);
  });

  it('conAvisos reenvía todo al publicador y avisa en decision.nueva, aunque el aviso falle', async () => {
    const publicados: MensajeMundo[] = [];
    const llamadas: string[] = [];
    const publicador = conAvisos({ publicar: (m) => publicados.push(m) }, {
      alDecision: async (d) => { llamadas.push(d.id); throw new Error('sin red'); },
    });
    const nueva: MensajeMundo = { tipo: 'decision.nueva', decision: decision({ id: 'd-3' }) };
    publicador.publicar(nueva);
    publicador.publicar({ tipo: 'decision.resuelta', id: 'd-3' } as unknown as MensajeMundo);
    await new Promise((r) => setTimeout(r, 0));
    expect(publicados).toHaveLength(2);
    expect(llamadas).toEqual(['d-3']);
  });
});
