// Caso de uso: el respaldo nocturno de la base (a las 3:00 de Bogotá). Copia la base, deja solo
// las últimas 7 copias y guarda el resultado. Si falla, deja un hito en Actividad; tras varias
// noches seguidas sin respaldo, la revisión de alertas pone la tarjeta en la bandeja y la cierra
// sola con el siguiente respaldo que funcione.
import { estadoTrasRespaldo, nombreRespaldo, respaldosABorrar, type EstadoRespaldo, type ResultadoRespaldo } from '../domain/respaldos';
import type { PuertoRespaldos } from '../ports/respaldos';
import type { DepsOficina } from './dependencias';

export const AJUSTE_RESPALDO = 'respaldo';

export function crearRespaldarBase(deps: DepsOficina & { respaldos: PuertoRespaldos }, revisarAlertas: () => void) {
  const { almacen, publicador, reloj, nuevoId, respaldos } = deps;
  return async (): Promise<ResultadoRespaldo> => {
    const fecha = reloj.ahora();
    const archivo = nombreRespaldo(fecha);
    let resultado: ResultadoRespaldo;
    try {
      await respaldos.crear(archivo);
      for (const viejo of respaldosABorrar(await respaldos.listar())) await respaldos.borrar(viejo);
      resultado = { fecha, ok: true, archivo };
    } catch (e) {
      resultado = { fecha, ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    const estado = estadoTrasRespaldo(almacen.leerAjuste<EstadoRespaldo>(AJUSTE_RESPALDO), resultado);
    if (resultado.ok) {
      almacen.guardar({ ajustes: { [AJUSTE_RESPALDO]: estado }, eventos: [{ tipo: 'respaldo.creado', payload: { archivo }, fecha }] });
    } else {
      const texto = `Falló el respaldo nocturno de la base: ${resultado.error}`;
      almacen.guardar({
        ajustes: { [AJUSTE_RESPALDO]: estado },
        actividad: [{ id: `a-${nuevoId()}`, fecha, areaId: 'devsecops', etiqueta: 'IMPORTANTE', texto }],
        eventos: [{ tipo: 'respaldo.fallido', payload: { error: resultado.error, fallosSeguidos: estado.fallosSeguidos }, fecha }],
      });
      publicador.publicar({ tipo: 'notificacion', areaId: 'devsecops', etiqueta: 'IMPORTANTE', texto });
    }
    revisarAlertas();
    return resultado;
  };
}
