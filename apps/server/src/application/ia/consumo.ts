// Registra el consumo de cada llamada a Claude (los tokens que reporta el SDK por modelo) y
// publica el uso del plan y los contadores actualizados.
import type { Alertas, UsoIA } from '@jt/shared';
import type { RegistroConsumo } from '../../domain/ia/consumo';
import type { Almacen } from '../../ports/almacen';
import type { ConsumoModelo } from '../../ports/modelo-ia';
import type { Publicador } from '../../ports/publicador';
import type { Reloj } from '../../ports/reloj';
import { estadoContadores } from '../consultar-metricas';

export interface DepsConsumo {
  almacen: Almacen;
  publicador: Publicador;
  reloj: Reloj;
  alertas: Alertas;
}

export type RegistrarConsumo = (llamada: { uso: UsoIA; personajeId?: string }, consumo: ConsumoModelo[]) => void;

export function crearRegistrarConsumo({ almacen, publicador, reloj, alertas }: DepsConsumo): RegistrarConsumo {
  return ({ uso, personajeId }, consumo) => {
    if (!consumo.length) return;
    const fecha = reloj.ahora();
    almacen.guardar({
      consumo: consumo.map((c): RegistroConsumo => (personajeId ? { fecha, uso, personajeId, ...c } : { fecha, uso, ...c })),
    });
    const { metricas, niveles, consumo: plan } = estadoContadores(almacen, fecha, alertas);
    publicador.publicar({ tipo: 'consumo.actualizado', consumo: plan });
    publicador.publicar({ tipo: 'metricas.actualizadas', metricas, niveles });
  };
}
