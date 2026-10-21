// Genera el hash de la contraseña de Johan para ADMIN_PASSWORD_HASH.
// Uso, desde apps/server: pnpm crear-hash
// (con --filter desde la raíz no funciona: pnpm no le pasa la terminal y no se puede ocultar lo que escribes).
// Pide la contraseña dos veces sin mostrarla e imprime solo el hash. Nunca la guarda.
import { crearHash } from '../src/adapters/in/http/contrasena';

const MINIMO = 12;

function leerOculto(pregunta: string): Promise<string> {
  return new Promise((ok, falla) => {
    const entrada = process.stdin;
    if (!entrada.isTTY) return falla(new Error('Necesita una terminal interactiva: entra a apps/server y ejecuta "pnpm crear-hash".'));
    process.stdout.write(pregunta);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding('utf8');
    let texto = '';
    const tecla = (t: string) => {
      for (const c of t) {
        if (c === '\r' || c === '\n') {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.off('data', tecla);
          process.stdout.write('\n');
          return ok(texto);
        }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(1); }  // Ctrl+C
        if (c === '\u007f' || c === '\b') texto = texto.slice(0, -1);
        else texto += c;
      }
    };
    entrada.on('data', tecla);
  });
}

const primera = await leerOculto('Contraseña: ');
if (primera.length < MINIMO) {
  console.error(`Usa al menos ${MINIMO} caracteres.`);
  process.exit(1);
}
const segunda = await leerOculto('Repítela: ');
if (primera !== segunda) {
  console.error('No coinciden. Vuelve a intentarlo.');
  process.exit(1);
}
console.log('\nCopia esta línea en apps/server/.env:\n');
console.log(`ADMIN_PASSWORD_HASH=${crearHash(primera)}`);
