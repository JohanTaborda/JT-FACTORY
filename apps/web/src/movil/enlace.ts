// Enlace directo a una decisión: el aviso del celular abre /?decision=<id> y la oficina despliega
// esa tarjeta. Solo se acepta algo con forma de id, nunca texto arbitrario.
const ID = /^[\w-]{1,64}$/;

export function decisionDelEnlace(search: string): string | null {
  const id = new URLSearchParams(search).get('decision');
  return id && ID.test(id) ? id : null;
}
