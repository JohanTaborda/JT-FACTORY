import type { Hallazgo } from '@jt/shared';
import { describe, expect, it } from 'vitest';
import { ids } from '../../test/datos';
import { AlmacenMemoria, ContenedorFalso, CopiasFalsas, PublicadorMemoria, RelojFijo } from '../../test/dobles';
import type { LlamadaIA } from '../ports/modelo-ia';
import { AJUSTE_REVISADO, AJUSTE_ULTIMA, crearAuditoria, type DepsAuditoria } from './auditoria';

const A = 'JohanTaborda/factory-pruebas';
const B = 'JohanTaborda/tesloapp';
const AHORA = '2026-12-18T09:00';

const respuesta = (hallazgos: unknown[], resumen = 'Revisé los cambios.') => JSON.stringify({ hallazgos, resumen });
const hallazgoIA = (extra: Record<string, unknown> = {}) => ({
  severidad: 'media', titulo: 'El total no suma el envío', archivo: 'src/carrito.ts', linea: 42, especialista: 'johnatan',
  detalle: 'Qué pasa: el total ignora el envío. Evidencia: src/carrito.ts:42 suma solo los productos.', ...extra,
});

function montar(o: { respuestas?: (string | Error)[]; tokens?: number; repos?: string[]; reservar?: boolean; pausa?: boolean } = {}) {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const copias = new CopiasFalsas();
  const contenedor = new ContenedorFalso();
  const llamadas: LlamadaIA[] = [];
  const respuestas = [...(o.respuestas ?? [])];
  const hitos: string[] = [];
  const ocupado: (string | null)[] = [];
  const lugares = { reservados: 0, liberados: 0 };
  const deps: DepsAuditoria = {
    almacen, publicador, reloj: new RelojFijo(AHORA), nuevoId: ids('x'), copias, contenedor,
    config: { intervaloDias: 7, ventanaPrimeraDias: 7, maxTokensRepo: 250_000 },
    modelo: { modelo: 'claude-opus-5-5', esfuerzo: 'medium' },
    sistema: 'Eres Martín.',
    async llamar(l) {
      llamadas.push(l);
      const r = respuestas.shift() ?? respuesta([]);
      if (r instanceof Error) throw r;
      return { texto: r, tokens: o.tokens ?? 1000 };
    },
    hito: (_area, texto) => { hitos.push(texto); },
    ponerOcupado: (_id, texto) => { ocupado.push(texto); },
    lugares: {
      reservar: () => { if (o.reservar === false) return false; lugares.reservados++; return true; },
      liberar: () => { lugares.liberados++; },
    },
    repos: () => o.repos ?? [A],
    planEnPausa: () => o.pausa ?? false,
    iaNoDisponible: () => null,
  };
  return { almacen, publicador, copias, contenedor, llamadas, hitos, ocupado, lugares, auditoria: crearAuditoria(deps) };
}

const conCambios = (copias: CopiasFalsas, repo = A) => {
  copias.diffs[repo] = { diff: 'diff --git a/src/carrito.ts b/src/carrito.ts\n+  return productos;', archivos: ['src/carrito.ts'], cabeza: 'abc123', desde: null };
};

describe('revisión semanal de Martín', () => {
  it('guarda los hallazgos y solo los de severidad media para arriba llegan a la bandeja', async () => {
    const m = montar({ respuestas: [respuesta([hallazgoIA(), hallazgoIA({ severidad: 'baja', titulo: 'Nombre poco claro' }), hallazgoIA({ severidad: 'critica', titulo: 'Clave en el código' })])] });
    conCambios(m.copias);
    await m.auditoria.revisarSiToca();
    const hs = m.almacen.leerHallazgos();
    expect(hs.map((h) => [h.titulo, h.severidad, h.estado, h.origen, h.repo])).toEqual(expect.arrayContaining([
      ['El total no suma el envío', 'media', 'nuevo', 'auditoria', A],
      ['Nombre poco claro', 'baja', 'nuevo', 'auditoria', A],
      ['Clave en el código', 'critica', 'nuevo', 'auditoria', A],
    ]));
    const tarjetas = m.almacen.decisiones.filter((d) => d.tipo === 'hallazgo');
    expect(tarjetas.map((d) => d.prioridad).sort()).toEqual(['media', 'urgente']);
    expect(m.publicador.mensajes.filter((x) => x.tipo === 'hallazgo.nuevo')).toHaveLength(3);
    expect(m.publicador.mensajes.filter((x) => x.tipo === 'decision.nueva')).toHaveLength(2);
    // Martín revisa con su modelo, solo lectura y sobre la copia de la revisión.
    expect(m.llamadas[0]).toMatchObject({ uso: 'auditoria', personajeId: 'martin', herramientas: { permitidas: ['Read', 'Grep', 'Glob'], carpeta: 'C:/corridas/factory-pruebas/auditoria-20261218' } });
    expect(m.llamadas[0]!.mensaje).toContain('+  return productos;');
    // La próxima revisión parte de lo revisado, y la copia se borra.
    expect(m.almacen.leerAjuste(AJUSTE_REVISADO)).toEqual({ [A]: 'abc123' });
    expect(m.almacen.leerAjuste(AJUSTE_ULTIMA)).toBe(AHORA);
    expect(m.copias.borradas).toContain('C:/corridas/factory-pruebas/auditoria-20261218');
    expect(m.hitos.at(-1)).toMatch(/3 hallazgos/);
    expect(m.ocupado).toEqual(['Revisa los cambios de factory-pruebas', null]);
  });

  it('no repite un hallazgo abierto o descartado', async () => {
    const m = montar({ respuestas: [respuesta([hallazgoIA()])] });
    conCambios(m.copias);
    const viejo: Hallazgo = { id: 'h-0', origen: 'auditoria', severidad: 'media', titulo: 'El total NO suma el envío', detalle: 'x', repo: A, archivo: 'src/carrito.ts', estado: 'descartado', fecha: '2026-12-01T09:00' };
    m.almacen.guardar({ hallazgos: [viejo] });
    await m.auditoria.revisarAhora();
    expect(m.almacen.leerHallazgos()).toEqual([viejo]);
    // Martín sabe qué ya se reportó en ese repositorio.
    expect(m.llamadas[0]!.mensaje).toContain('El total NO suma el envío');
  });

  it('un repositorio sin cambios no llama a Claude y avanza lo revisado', async () => {
    const m = montar();
    await m.auditoria.revisarAhora();
    expect(m.llamadas).toHaveLength(0);
    expect(m.hitos.join(' ')).toMatch(/sin cambios/);
    expect(m.almacen.leerAjuste(AJUSTE_ULTIMA)).toBe(AHORA);
  });

  it('parte del último commit revisado; la primera vez, de la ventana de días', async () => {
    const m = montar();
    m.almacen.guardar({ ajustes: { [AJUSTE_REVISADO]: { [A]: 'viejo1' } } });
    await m.auditoria.revisarAhora();
    expect(m.copias.pedidosDiff[0]).toMatchObject({ base: 'viejo1', ventanaDias: 7 });
    const n = montar({ repos: [B] });
    await n.auditoria.revisarAhora();
    expect(n.copias.pedidosDiff[0]).toMatchObject({ base: null, ventanaDias: 7 });
  });

  it('si pasa el tope de tokens del repositorio, guarda lo encontrado pero no avanza lo revisado', async () => {
    const m = montar({ respuestas: [respuesta([hallazgoIA()])], tokens: 300_000 });
    conCambios(m.copias);
    await m.auditoria.revisarAhora();
    expect(m.almacen.leerHallazgos()).toHaveLength(1);
    expect(m.almacen.leerAjuste(AJUSTE_REVISADO)).toBeNull();
    expect(m.hitos.join(' ')).toMatch(/tope/);
  });

  it('corre npm audit en Docker si hay archivo de bloqueo, y se lo da a Martín', async () => {
    const m = montar({ respuestas: [respuesta([])] });
    conCambios(m.copias);
    m.contenedor.resultados.push({ codigo: 1, salida: JSON.stringify({ vulnerabilities: { lodash: { severity: 'high', via: ['Prototype Pollution'], fixAvailable: true } } }) });
    await m.auditoria.revisarAhora();
    expect(m.contenedor.ejecuciones[0]).toMatchObject({ imagen: 'node:24-bookworm', comando: 'npm audit --json' });
    expect(m.llamadas[0]!.mensaje).toContain('lodash');
    expect(m.llamadas[0]!.mensaje).toContain('high');
  });

  it('un repositorio que falla no detiene a los demás, y el lugar se libera', async () => {
    const m = montar({ repos: [A, B], respuestas: [new Error('Claude no respondió'), respuesta([hallazgoIA()])] });
    conCambios(m.copias, A);
    conCambios(m.copias, B);
    await m.auditoria.revisarAhora();
    expect(m.almacen.leerHallazgos().map((h) => h.repo)).toEqual([B]);
    expect(m.hitos.join(' ')).toMatch(/factory-pruebas.*Claude no respondió/);
    expect(m.lugares).toEqual({ reservados: 1, liberados: 1 });
    // Falló un repositorio: la revisión no queda completa y se reintenta a la hora siguiente.
    expect(m.almacen.leerAjuste(AJUSTE_ULTIMA)).toBeNull();
    expect(m.almacen.leerAjuste(AJUSTE_REVISADO)).toEqual({ [B]: 'abc123' });
    expect(m.ocupado.at(-1)).toBeNull();
  });

  it('espera si el plan está en pausa, si no hay lugar o si ya está revisando', async () => {
    expect(await montar({ pausa: true }).auditoria.revisarAhora()).toBe('en_pausa');
    expect(await montar({ reservar: false }).auditoria.revisarAhora()).toBe('sin_lugar');
    const m = montar({ respuestas: [respuesta([])] });
    conCambios(m.copias);
    const primera = m.auditoria.revisarAhora();
    expect(m.auditoria.enCurso()).toBe(true);
    expect(await m.auditoria.revisarAhora()).toBe('en_curso');
    expect(await primera).toBe('terminada');
    expect(m.auditoria.enCurso()).toBe(false);
  });

  it('iniciar (el botón) responde enseguida, sin esperar a que termine la revisión', async () => {
    const m = montar({ respuestas: [respuesta([])] });
    conCambios(m.copias);
    expect(m.auditoria.iniciar()).toBe('iniciada');
    expect(m.auditoria.iniciar()).toBe('en_curso');
    expect(montar({ pausa: true }).auditoria.iniciar()).toBe('en_pausa');
    expect(montar({ reservar: false }).auditoria.iniciar()).toBe('sin_lugar');
    await m.auditoria.esperar();
    expect(m.auditoria.enCurso()).toBe(false);
  });

  it('revisarSiToca no arranca antes de los 7 días', async () => {
    const m = montar();
    m.almacen.guardar({ ajustes: { [AJUSTE_ULTIMA]: '2026-12-12T09:00' } });
    await m.auditoria.revisarSiToca();
    expect(m.copias.pedidosDiff).toHaveLength(0);
    m.almacen.guardar({ ajustes: { [AJUSTE_ULTIMA]: '2026-12-11T09:00' } });
    await m.auditoria.revisarSiToca();
    expect(m.copias.pedidosDiff).toHaveLength(1);
  });

  it('una respuesta sin el formato se pide una vez más con el error', async () => {
    const m = montar({ respuestas: ['no es json', respuesta([hallazgoIA()])] });
    conCambios(m.copias);
    await m.auditoria.revisarAhora();
    expect(m.llamadas).toHaveLength(2);
    expect(m.llamadas[1]!.mensaje).toContain('no cumplía el formato');
    expect(m.almacen.leerHallazgos()).toHaveLength(1);
  });
});
