// Hash de la contraseña con scrypt (node:crypto). Formato: scrypt$N$r$p$sal$hash, en base64.
// La contraseña nunca se guarda: solo este hash, en ADMIN_PASSWORD_HASH.
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const N = 2 ** 15;
const R = 8;
const P = 1;
const LARGO = 64;
const memoria = (n: number, r: number) => 256 * n * r;

export function crearHash(contrasena: string): string {
  const sal = randomBytes(16);
  const hash = scryptSync(contrasena, sal, LARGO, { N, r: R, p: P, maxmem: memoria(N, R) });
  return ['scrypt', N, R, P, sal.toString('base64'), hash.toString('base64')].join('$');
}

export function verificarHash(contrasena: string, guardado: string): boolean {
  const partes = guardado.split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [n, r, p] = partes.slice(1, 4).map(Number);
  const sal = Buffer.from(partes[4], 'base64');
  const esperado = Buffer.from(partes[5], 'base64');
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0) || n > 2 ** 20 || !sal.length || !esperado.length) return false;
  try {
    const calculado = scryptSync(contrasena, sal, esperado.length, { N: n, r, p, maxmem: memoria(n, r) * 2 });
    return timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}
