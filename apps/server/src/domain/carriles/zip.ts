// Importar un ZIP (parte 5c de la fase 11): qué archivos entran al repositorio vacío de Johan y
// cuáles no. Sin dependencias ni archivos: el adaptador lee el ZIP y escribe lo que este plan dice.

export const LIMITES_ZIP = {
  /** El ZIP completo. */
  maxZip: 100 * 1024 * 1024,
  /** Un archivo dentro del ZIP: lo más grande queda fuera (no se sube a GitHub). */
  maxArchivo: 50 * 1024 * 1024,
};

/** Una entrada del ZIP: su nombre tal como viene y su tamaño sin comprimir. */
export interface EntradaZip {
  nombre: string;
  tamano: number;
}

export interface PlanImportacion {
  /** Lo que se escribe en la copia: el nombre en el ZIP y la ruta dentro del repositorio. */
  incluir: { nombre: string; destino: string }[];
  /** Lo que se deja fuera, con el motivo, para listarlo en el PR. */
  excluidos: { ruta: string; motivo: string }[];
}

const CARPETAS_FUERA: Record<string, string> = {
  node_modules: 'dependencias (node_modules)',
  '.git': 'historial de Git (.git)',
  dist: 'compilado (dist)',
  build: 'compilado (build)',
};

const partes = (nombre: string) => nombre.replace(/\\/g, '/').split('/').filter((p) => p !== '' && p !== '.');

/** Una ruta absoluta, con unidad de Windows o con ".." saldría de la carpeta del repositorio. */
function rutaInsegura(nombre: string) {
  const n = nombre.replace(/\\/g, '/');
  return n.startsWith('/') || /^[A-Za-z]:/.test(n) || partes(n).includes('..');
}

function motivoExclusion(destino: string, tamano: number): string | null {
  const ps = destino.split('/');
  for (const p of ps.slice(0, -1)) if (CARPETAS_FUERA[p]) return CARPETAS_FUERA[p];
  const archivo = ps.at(-1)!;
  if (/^\.env(\..*)?$/.test(archivo) && archivo !== '.env.example') return 'archivo de entorno con secretos';
  if (tamano > LIMITES_ZIP.maxArchivo) return 'pesa más de 50 MB';
  return null;
}

/**
 * El plan de importación: sin la carpeta raíz común (los ZIP suelen traer "mi-app/…"), sin
 * dependencias, compilados, Git, secretos ni archivos enormes. Un ZIP con rutas inseguras o enlaces
 * simbólicos se rechaza entero.
 */
export function planImportacion(entradas: EntradaZip[], enlaces: string[]): PlanImportacion | { error: string } {
  const insegura = entradas.find((x) => rutaInsegura(x.nombre));
  if (insegura) return { error: `El ZIP tiene una ruta que sale de la carpeta: «${insegura.nombre}». La fábrica no lo importa.` };
  if (enlaces.length) return { error: `El ZIP tiene enlaces simbólicos (${enlaces.slice(0, 3).map((x) => `«${x}»`).join(', ')}): la fábrica no los importa.` };
  const archivos = entradas.filter((x) => !/[\\/]$/.test(x.nombre) && partes(x.nombre).length);
  const raices = new Set(archivos.map((x) => (partes(x.nombre).length > 1 ? partes(x.nombre)[0] : null)));
  const raiz = raices.size === 1 && !raices.has(null) ? [...raices][0] : null;
  const plan: PlanImportacion = { incluir: [], excluidos: [] };
  for (const x of archivos) {
    const destino = (raiz ? partes(x.nombre).slice(1) : partes(x.nombre)).join('/');
    const motivo = motivoExclusion(destino, x.tamano);
    if (motivo) plan.excluidos.push({ ruta: destino, motivo });
    else plan.incluir.push({ nombre: x.nombre, destino });
  }
  if (!plan.incluir.length) return { error: 'El ZIP no tiene archivos para importar (solo dependencias, compilados o secretos).' };
  return plan;
}

/**
 * Los enlaces simbólicos del ZIP, leídos de su directorio central: una entrada hecha en Unix cuyo
 * modo es de enlace. Si el ZIP no se puede leer, no devuelve nada (el adaptador fallará al abrirlo).
 */
export function enlacesDelZip(datos: Uint8Array): string[] {
  const vista = new DataView(datos.buffer, datos.byteOffset, datos.byteLength);
  let fin = -1;
  for (let i = datos.length - 22; i >= Math.max(0, datos.length - 22 - 65_535); i--) {
    if (vista.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) return [];
  const total = vista.getUint16(fin + 10, true);
  let p = vista.getUint32(fin + 16, true);
  const enlaces: string[] = [];
  const texto = new TextDecoder();
  for (let n = 0; n < total && p + 46 <= datos.length; n++) {
    if (vista.getUint32(p, true) !== 0x02014b50) break;
    const sistema = vista.getUint8(p + 5);
    const largoNombre = vista.getUint16(p + 28, true);
    const largoExtra = vista.getUint16(p + 30, true);
    const largoComentario = vista.getUint16(p + 32, true);
    const modo = (vista.getUint32(p + 38, true) >>> 16) & 0o170000;
    if (sistema === 3 && modo === 0o120000) enlaces.push(texto.decode(datos.subarray(p + 46, p + 46 + largoNombre)));
    p += 46 + largoNombre + largoExtra + largoComentario;
  }
  return enlaces;
}

const ARCHIVOS_DE_REPO_VACIO = /^(readme(\..*)?|license(\..*)?|licence(\..*)?|\.gitignore|\.gitattributes)$/i;

/** Un repositorio recién creado en GitHub: solo README, licencia y archivos de Git (sin contar .git). */
export const repoVacio = (nombres: string[]) => nombres.every((n) => ARCHIVOS_DE_REPO_VACIO.test(n));

/** El título del PR de importación, en Conventional Commits y con máximo 72 caracteres. */
export function tituloImportacion(nombreZip: string) {
  const base = 'chore: importar proyecto desde ';
  const max = 72 - base.length;
  return base + (nombreZip.length > max ? `${nombreZip.slice(0, max - 1)}…` : nombreZip);
}

/** El cuerpo del PR de importación: cuánto entró y qué se dejó fuera (hasta 50 rutas). */
export function cuerpoImportacion(nombreZip: string, corrida: number, plan: PlanImportacion) {
  const n = plan.incluir.length;
  const lineas = [
    `Importa el proyecto del ZIP «${nombreZip}»: ${n} archivo${n === 1 ? '' : 's'}.`,
    'Al fusionarlo, la corrida sigue sola con el pedido sobre develop.',
  ];
  if (plan.excluidos.length) {
    lineas.push('', '## No se importaron', '', ...plan.excluidos.slice(0, 50).map((x) => `- \`${x.ruta}\`: ${x.motivo}`));
    if (plan.excluidos.length > 50) lineas.push(`- … y ${plan.excluidos.length - 50} más.`);
  }
  lineas.push('', '---', `Corrida ${corrida} de JT Factory`);
  return lineas.join('\n');
}
