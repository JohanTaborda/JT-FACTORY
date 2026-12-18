// Cómo se instala y se prueba el proyecto de una corrida dentro de Docker: lo que diga su
// fabrica.json o, si no lo tiene, lo que se detecta del package.json y del archivo de bloqueo.

/** Lo que el proyecto dice de sí mismo para correr en Docker (fabrica.json o lo que se detecta). */
export interface ArchivosProyecto {
  fabrica?: string;
  packageJson?: string;
  /** Nombres de los archivos de bloqueo que hay en la raíz (package-lock.json, pnpm-lock.yaml…). */
  bloqueos: string[];
}

export const IMAGEN_BASE = 'node:24-bookworm';

export interface ConfigProyecto {
  imagen: string;
  /** null: no hay nada que instalar. */
  instalar: string | null;
  /** null: el proyecto no tiene pruebas (la primera corrida las configura). */
  pruebas: string | null;
  /**
   * Cómo arrancar con datos de ejemplo para la pantalla de Proyectos, con {puerto} donde va el
   * puerto. Solo lo declara fabrica.json: null significa que el proyecto no tiene modo de ejemplo.
   */
  vistaPrevia: string | null;
}

/** Un texto no vacío de fabrica.json, o undefined. */
const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

const GESTORES: [string, string, string][] = [
  ['pnpm-lock.yaml', 'corepack enable && pnpm install --frozen-lockfile', 'corepack enable && pnpm test'],
  ['yarn.lock', 'corepack enable && yarn install --immutable', 'corepack enable && yarn test'],
  ['package-lock.json', 'npm ci', 'npm test'],
];

export function configProyecto(a: ArchivosProyecto): ConfigProyecto {
  let instalar: string | null = null;
  let pruebas: string | null = null;
  if (a.packageJson !== undefined) {
    const gestor = GESTORES.find(([archivo]) => a.bloqueos.includes(archivo));
    instalar = gestor?.[1] ?? 'npm install';
    let tieneTest = false;
    try { tieneTest = !!(JSON.parse(a.packageJson) as { scripts?: Record<string, string> }).scripts?.test; } catch { /* package.json roto */ }
    if (tieneTest) pruebas = gestor?.[2] ?? 'npm test';
  }
  let propio: { imagen?: string; instalar?: string; pruebas?: string; vistaPrevia?: string } = {};
  if (a.fabrica) {
    try {
      const v = JSON.parse(a.fabrica) as Record<string, unknown>;
      if (v && typeof v === 'object') propio = { imagen: texto(v.imagen), instalar: texto(v.instalar), pruebas: texto(v.pruebas), vistaPrevia: texto(v.vistaPrevia) };
    } catch { /* fabrica.json roto: se usa lo detectado */ }
  }
  return { imagen: propio.imagen ?? IMAGEN_BASE, instalar: propio.instalar ?? instalar, pruebas: propio.pruebas ?? pruebas, vistaPrevia: propio.vistaPrevia ?? null };
}

/** Marca en el volumen de node_modules: la copia del archivo de bloqueo con el que se instaló. */
const MARCA = 'node_modules/.jtf-bloqueo';

/**
 * El comando de la vista previa: instalar si hace falta y arrancar en modo de ejemplo en ese puerto.
 * node_modules vive en un volumen de Docker que se conserva: solo se reinstala cuando el archivo de
 * bloqueo cambió desde la última vez (npm ci borra node_modules entero, y con él la caché de Vite).
 * Sin archivo de bloqueo no hay con qué comparar y se instala siempre.
 */
export function comandoVistaPrevia(c: ConfigProyecto, puerto: number, bloqueos: string[] = []): string | null {
  if (!c.vistaPrevia) return null;
  const arrancar = c.vistaPrevia.replaceAll('{puerto}', String(puerto));
  if (!c.instalar) return arrancar;
  const bloqueo = GESTORES.find(([archivo]) => bloqueos.includes(archivo))?.[0];
  if (!bloqueo) return `${c.instalar} && ${arrancar}`;
  return `if [ -f ${MARCA} ] && cmp -s ${bloqueo} ${MARCA}; then echo 'Dependencias al día: no se reinstalan.'; `
    + `else ${c.instalar} && cp ${bloqueo} ${MARCA}; fi && ${arrancar}`;
}
