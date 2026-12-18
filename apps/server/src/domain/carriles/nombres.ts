// Nombres que salen del texto de una petición: la carpeta de la corrida y su rama
// (corrida-<n>-<resumen>). Minúsculas, con guiones y sin tildes ni ñ, como pide el Flujo de Git.

/** Las primeras palabras del texto, sin tildes ni signos: "el-boton-de-pagar-no". */
export function resumenCorto(texto: string): string {
  const palabras = texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 5);
  const r = palabras.join('-').slice(0, 40).replace(/-+$/, '');
  return r || 'pedido';
}
