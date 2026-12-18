import { describe, expect, it } from 'vitest';
import { ALERTAS, ids, prRemoto } from '../../test/datos';
import { AlmacenMemoria, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import { crearDespacharDecision } from './despachar-decision';
import { crearMonitorGithub } from './monitor-github';
import { crearProcesarEventoPr } from './procesar-evento-pr';
import { crearRevisarAlertas } from './revisar-alertas';

/** Un servidor sobre un almacén: montarlo otra vez con el mismo almacén es reiniciarlo. */
function arrancar(almacen: AlmacenMemoria, reloj = new RelojFijo('2026-10-20T10:00'), prefijo = 'd') {
  const publicador = new PublicadorMemoria();
  const deps = { almacen, publicador, reloj, alertas: ALERTAS, nuevoId: ids(prefijo) };
  const monitor = crearMonitorGithub({ publicador, tieneToken: true });
  return {
    publicador, reloj, monitor,
    procesar: crearProcesarEventoPr(deps),
    revisar: crearRevisarAlertas(deps, monitor),
    despachar: crearDespacharDecision(deps),
  };
}

const viejo = (numero: number) =>
  prRemoto({ numero, abierto: '2026-10-15T10:00', url: 'https://github.com/johan/prueba/pull/' + numero, sha: 's' + numero });
const pendientes = (almacen: AlmacenMemoria, clave: string) =>
  almacen.decisiones.filter((d) => d.alerta?.clave === clave && d.estado === 'pendiente');

describe('caso de uso: revisar las alertas', () => {
  it('con el paso del tiempo sube la prioridad, llega la alerta de PRs estancados y los contadores cambian de color, sin repetir avisos', () => {
    const almacen = new AlmacenMemoria();
    const s = arrancar(almacen);
    s.procesar({ tipo: 'pr', pr: prRemoto({ abierto: '2026-10-20T10:00' }) });
    s.revisar();

    s.publicador.mensajes = [];
    s.revisar();
    expect(s.publicador.mensajes).toEqual([]);          // nada cambió

    s.reloj.fecha = '2026-10-22T10:01';                 // más de 2 días y más de 24 h esperando
    s.revisar();
    expect(s.publicador.tipos()).toEqual(['decision.nueva', 'decision.actualizada', 'metricas.actualizadas']);
    expect(almacen.decisiones.find((d) => d.tipo === 'revisar_pr')!.prioridad).toBe('alta');
    expect(almacen.decisiones.find((d) => d.tipo === 'alerta')!.titulo).toBe('1 PR lleva más de 2 días esperando');
    expect(s.publicador.ultimo('metricas.actualizadas')!.niveles).toMatchObject({ prs: 'rojo', esperan: 'rojo' });

    s.publicador.mensajes = [];
    s.revisar();
    expect(s.publicador.mensajes).toEqual([]);
  });

  it('PRs estancados: archivada no vuelve al reiniciar ni en la siguiente consulta; vuelve si otro PR pasa el umbral', async () => {
    const almacen = new AlmacenMemoria();
    const s = arrancar(almacen);
    s.procesar({ tipo: 'pr', pr: viejo(1) }, { inicial: true });
    s.procesar({ tipo: 'pr', pr: viejo(2) }, { inicial: true });
    s.revisar();
    const alerta = pendientes(almacen, 'prs_estancados')[0];
    expect(alerta.enlaces).toHaveLength(2);

    expect(await s.despachar(alerta.id, 'archivar')).toEqual({ ok: true });
    s.revisar();
    expect(pendientes(almacen, 'prs_estancados')).toEqual([]);

    // Reinicio: deps nuevas sobre el mismo almacén (ids nuevos para no chocar).
    const otra = arrancar(almacen, new RelojFijo('2026-10-20T10:05'), 'r');
    otra.procesar({ tipo: 'pr', pr: viejo(1) });
    otra.procesar({ tipo: 'pr', pr: viejo(2) });
    otra.revisar();
    expect(pendientes(almacen, 'prs_estancados')).toEqual([]);

    otra.procesar({ tipo: 'pr', pr: viejo(3) });
    otra.revisar();
    expect(pendientes(almacen, 'prs_estancados')).toHaveLength(1);
  });

  it('PRs estancados: "Ya la atendí" la deja resuelta en el historial con la acción ejecutada', async () => {
    const almacen = new AlmacenMemoria();
    const s = arrancar(almacen);
    s.procesar({ tipo: 'pr', pr: viejo(1) }, { inicial: true });
    s.revisar();
    const alerta = pendientes(almacen, 'prs_estancados')[0];
    expect(await s.despachar(alerta.id, 'atender')).toEqual({ ok: true });
    expect(almacen.leerHistorial(10)[0]).toMatchObject({ id: alerta.id, estado: 'resuelta', eleccion: 'atender', resultado: 'Atendida por Johan.' });
  });

  it('token inválido: la alerta llega en cuanto se sabe, y archivada no vuelve aunque el servidor se reinicie con el mismo token', async () => {
    const almacen = new AlmacenMemoria();
    const s = arrancar(almacen);
    s.monitor.actualizar({ estado: 'invalido', huella: 'h1' });
    s.revisar();
    const alerta = pendientes(almacen, 'token_github_acceso')[0];
    expect(alerta).toMatchObject({ prioridad: 'urgente' });
    expect(await s.despachar(alerta.id, 'archivar')).toEqual({ ok: true });

    const otra = arrancar(almacen, undefined, 'r');
    otra.monitor.actualizar({ estado: 'invalido', huella: 'h1' });
    otra.revisar();
    expect(pendientes(almacen, 'token_github_acceso')).toEqual([]);
  });

  it('cuando el token vuelve a funcionar, la alerta pendiente queda cerrada con su motivo', () => {
    const almacen = new AlmacenMemoria();
    const s = arrancar(almacen);
    s.monitor.actualizar({ estado: 'invalido', huella: 'h1' });
    s.revisar();
    s.monitor.actualizar({ estado: 'ok', huella: 'h2' });
    s.revisar();
    expect(almacen.decisiones.find((d) => d.alerta?.clave === 'token_github_acceso')).toMatchObject({
      estado: 'cerrada', resultado: 'El token de GitHub volvió a funcionar.',
    });
    expect(s.publicador.ultimo('decision.resuelta')).toMatchObject({ estado: 'cerrada' });
  });
});
