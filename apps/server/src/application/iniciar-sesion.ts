// Caso de uso: iniciar sesión. Solo hay un usuario (Johan) y se entra solo con contraseña. Tras
// 3 fallos seguidos cada intento espera el doble que el anterior (1 s, 2 s, 4 s… hasta 5 min).
import type { Reloj } from '../ports/reloj';

export type ResultadoSesion =
  | { ok: true }
  | { ok: false; motivo: 'incorrecta' }
  | { ok: false; motivo: 'espera'; esperaSegundos: number };

const FALLOS_LIBRES = 3;
const ESPERA_MAXIMA_S = 300;

export function crearIniciarSesion({ reloj, verificar }: {
  reloj: Reloj;
  /** Compara la contraseña con el hash guardado (lo implementa el adaptador). */
  verificar: (contrasena: string) => boolean;
}) {
  let fallos = 0;
  let bloqueadoHasta = 0;

  return (contrasena: string): ResultadoSesion => {
    const ahora = reloj.ms();
    if (ahora < bloqueadoHasta) return { ok: false, motivo: 'espera', esperaSegundos: Math.ceil((bloqueadoHasta - ahora) / 1000) };
    if (verificar(contrasena)) {
      fallos = 0;
      bloqueadoHasta = 0;
      return { ok: true };
    }
    fallos++;
    if (fallos >= FALLOS_LIBRES) bloqueadoHasta = ahora + Math.min(2 ** (fallos - FALLOS_LIBRES), ESPERA_MAXIMA_S) * 1000;
    return { ok: false, motivo: 'incorrecta' };
  };
}
