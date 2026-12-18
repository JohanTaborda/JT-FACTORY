import { describe, expect, it } from 'vitest';
import type { Decision, Memoria, Mensaje, Metricas, PresupuestoTokens } from '@jt/shared';
import { AHORA, decision, prGuardado } from '../../../test/datos';
import { calcularMetricas } from '../office/metrics';
import { armarContexto, lineasDelArea } from './contexto';
import { calcularConsumo, tokensQueCuentan, type RegistroConsumo } from './consumo';
import { formatearHistorial, ventanaHistorial } from './historial';
import { memoriaDeDecision, memoriasDeResumen, seleccionarMemorias } from './memorias';
import { armarSistema, estimarTokens, sistemaRevision } from './prompt';

const PRESUPUESTO: PresupuestoTokens = { sistema: 1200, fabrica: 500, memorias: 400, maxMemorias: 8, historial: 600, maxMensajes: 6, respuesta: 700 };
const metricas = (cambios: Partial<Metricas> = {}): Metricas => ({ ...calcularMetricas({ prs: [], decisiones: [] }, AHORA), ...cambios });
const PENDIENTES = { errores: 13, hallazgos: 13 };

describe('prompt de sistema: prompt base de conversación + perfil', () => {
  it('reemplaza nombre y cargo y pega el perfil con sus dos bloques', () => {
    const base = 'Trabajas en JT Factory.\nEres {{nombre}}, {{cargo}}.\nReglas: corto.\n';
    const perfil = '<trabajo>\nCargo: X.\n</trabajo>\n<conversacion>\nTono: Y.\n</conversacion>\n';
    const s = armarSistema(base, perfil, { nombre: 'Mariana', cargo: 'Coordinadora de RevOps' });
    expect(s).toContain('Eres Mariana, Coordinadora de RevOps.');
    expect(s).not.toContain('{{');
    expect(s.indexOf('<trabajo>')).toBeGreaterThan(s.indexOf('Reglas'));
    expect(s).toContain('</conversacion>');
  });

  it('estima los tokens por caracteres (unos 4 por token)', () => {
    expect(estimarTokens('')).toBe(0);
    expect(estimarTokens('a'.repeat(400))).toBe(100);
    expect(estimarTokens('a'.repeat(401))).toBe(101);
  });
});

describe('prompt corto para la revisión de aclaraciones', () => {
  const perfil = [
    '<trabajo>',
    'Cargo: Coordinadora de DevSecOps.',
    'Área y equipo: DevSecOps. Tu equipo: Samuel (seguridad).',
    'Misión: desplegar sin sorpresas.',
    'Responsabilidades:',
    '- Abrir el PR solo con el CI en verde.',
    'Dominio técnico: CI/CD con GitHub Actions, Docker,',
    'servidores Linux y observabilidad.',
    'Punto de control: antes de abrir el PR, confirma que el CI pasó',
    'y que no hay secretos.',
    'No haces: fusionar PR.',
    '</trabajo>',
    '<conversacion>',
    'Personalidad y tono: calmada y de pocas palabras.',
    '</conversacion>',
  ].join('\n');

  it('conserva nombre, cargo, área, dominio técnico y punto de control; sin el bloque <conversacion> ni el tono', () => {
    const s = sistemaRevision(perfil, { nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' });
    expect(s).toContain('Eres Luisa, Coordinadora de DevSecOps, del área devsecops de JT Factory.');
    expect(s).toContain('Dominio técnico: CI/CD con GitHub Actions, Docker,\nservidores Linux y observabilidad.');
    expect(s).toContain('Punto de control: antes de abrir el PR, confirma que el CI pasó\ny que no hay secretos.');
    expect(s).not.toContain('<conversacion>');
    expect(s).not.toContain('tono');
    expect(s).not.toContain('Responsabilidades');
    expect(s).not.toContain('No haces');
    expect(estimarTokens(s)).toBeLessThan(estimarTokens(armarSistema('Base larga de conversación. '.repeat(40), perfil, { nombre: 'Luisa', cargo: 'x' })) / 2);
  });

  it('es idéntico entre llamadas del mismo personaje (para la caché)', () => {
    const a = sistemaRevision(perfil, { nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' });
    expect(sistemaRevision(perfil, { nombre: 'Luisa', cargo: 'Coordinadora de DevSecOps', areaId: 'devsecops' })).toBe(a);
  });
});

describe('contexto de la fábrica (plantilla de contexto)', () => {
  const datos = (cambios = {}) => ({
    ahora: AHORA, metricas: metricas({ prsPorRevisar: 2, entregadoSemana: 3, usoPlanSemana: 12 }), pendientes: PENDIENTES,
    areaId: 'devsecops' as const, lineasArea: ['- PR #7 en johan/prueba: «Agregar botón», abierto hace 1 día, CI en verde.'],
    memorias: [] as Memoria[], decisiones: [] as Decision[], ...cambios,
  });

  it('trae las métricas reales y dice "sin dato" para lo que la fábrica no sabe, sin fases ni inventos', () => {
    const c = armarContexto(datos(), PRESUPUESTO);
    expect(c).toContain('<fabrica>');
    expect(c).toContain('Hora: martes 20 de octubre, 10:00.');
    expect(c).toContain('PRs por revisar: 2.');
    expect(c).toContain('Entregado esta semana: 3.');
    expect(c).toContain('Uso del plan: 12 % del tope semanal de la fábrica.');
    expect(c).toContain('En curso: 0 (0 en cola).');
    expect(c).toContain('Errores en producción: sin dato (Sentry todavía no está conectado).');
    expect(c).toContain('Hallazgos abiertos: sin dato (Auditoría todavía no está conectada).');
    expect(c).not.toMatch(/fase \d/i);
    expect(c).not.toMatch(/Errores en producción: 0/);
  });

  it('incluye lo del área, hasta 8 memorias y las 3 últimas decisiones de Johan que afectan al área', () => {
    const memorias = Array.from({ length: 10 }, (_, i): Memoria => ({
      id: `m${i}`, coordinadorId: 'luisa', tipo: 'hecho', contenido: `hecho ${i}`, importancia: 3, fecha: `2026-10-1${i % 10}T09:00`,
    }));
    const decisiones = [
      decision({ id: 'a', estado: 'archivada', eleccion: 'archivar', resueltaEn: '2026-10-20T09:00', titulo: 'PR #1: Uno' }),
      decision({ id: 'b', estado: 'archivada', eleccion: 'archivar', resueltaEn: '2026-10-19T09:00', titulo: 'PR #2: Dos' }),
      decision({ id: 'c', estado: 'archivada', eleccion: 'archivar', resueltaEn: '2026-10-18T09:00', titulo: 'PR #3: Tres' }),
      decision({ id: 'd', estado: 'archivada', eleccion: 'archivar', resueltaEn: '2026-10-17T09:00', titulo: 'PR #4: Cuatro' }),
      decision({ id: 'e', estado: 'cerrada', eleccion: 'fusionado_en_github', resueltaEn: '2026-10-20T09:30', titulo: 'PR #5: Cinco' }),
      decision({ id: 'f', estado: 'archivada', eleccion: 'archivar', resueltaEn: '2026-10-20T09:40', titulo: 'Otra área', areaOrigenId: 'qa' }),
      decision({ id: 'g', titulo: 'Pendiente' }),
    ];
    const c = armarContexto(datos({ memorias, decisiones }), PRESUPUESTO);
    expect(c).toContain('<tu_area>\n- PR #7 en johan/prueba');
    expect((c.match(/^- .*hecho \d$/gm) ?? []).length).toBe(8);
    const recientes = c.slice(c.indexOf('<decisiones_recientes>'));
    expect(recientes).toContain('«PR #1: Uno» → Archivar');
    expect(recientes).toContain('«PR #3: Tres»');
    expect(recientes).not.toContain('Cuatro');          // solo las 3 últimas
    expect(recientes).not.toContain('Cinco');           // cerrada por GitHub: no la decidió Johan
    expect(recientes).not.toContain('Otra área');
    expect(recientes).not.toContain('Pendiente');
  });

  it('trae <tu_trabajo> con las corridas del personaje y lo recorta a su presupuesto', () => {
    const trabajo = Array.from({ length: 80 }, (_, i) => `- c-${i} · Ajuste · johan/prueba · terminada · 17 dic: «pedido número ${i} con texto»`);
    const c = armarContexto(datos({ trabajo }), { ...PRESUPUESTO, trabajo: 300 });
    const bloque = c.slice(c.indexOf('<tu_trabajo>'), c.indexOf('</tu_trabajo>'));
    expect(bloque).toContain('- c-0 · Ajuste');
    expect(bloque).toContain('(y ');
    expect(estimarTokens(bloque)).toBeLessThanOrEqual(300);
    expect(armarContexto(datos(), PRESUPUESTO)).toContain('<tu_trabajo>\n- Tu área no ha trabajado en corridas todavía.\n</tu_trabajo>');
  });

  it('sin memorias ni decisiones lo dice, en lugar de dejar el bloque vacío', () => {
    const c = armarContexto(datos(), PRESUPUESTO);
    expect(c).toContain('<memorias>\n- Sin memorias todavía.\n</memorias>');
    expect(c).toContain('<decisiones_recientes>\n- Sin decisiones recientes de Johan en tu área.\n</decisiones_recientes>');
  });

  it('respeta los presupuestos: el área se recorta y las memorias no pasan de su límite', () => {
    const lineasArea = Array.from({ length: 200 }, (_, i) => `- línea larga del área número ${i} con bastante texto para ocupar espacio`);
    const memorias = Array.from({ length: 8 }, (_, i): Memoria => ({
      id: `m${i}`, coordinadorId: 'luisa', tipo: 'hecho', contenido: 'x'.repeat(400), importancia: 3, fecha: AHORA,
    }));
    const c = armarContexto(datos({ lineasArea, memorias }), PRESUPUESTO);
    const bloque = (n: string) => c.slice(c.indexOf(`<${n}>`), c.indexOf(`</${n}>`));
    expect(estimarTokens(bloque('fabrica') + bloque('tu_area') + bloque('decisiones_recientes'))).toBeLessThanOrEqual(500);
    expect(bloque('tu_area')).toContain('(y ');                   // avisa que hay más
    expect(estimarTokens(bloque('memorias'))).toBeLessThanOrEqual(400);
  });
});

describe('lo del área en el contexto', () => {
  it('DevSecOps (Luisa) ve los PRs abiertos reales, con días y CI', () => {
    const prs = [prGuardado({ abierto: '2026-10-17T10:00', ci: 'rojo' }), prGuardado({ numero: 8, borrador: true }), prGuardado({ numero: 9, estado: 'fusionado' })];
    expect(lineasDelArea('devsecops', { prs, decisiones: [], ahora: AHORA, corridas: ['- Corridas en la fábrica ahora: ninguna en curso ni en cola.'] })).toEqual([
      '- Corridas en la fábrica ahora: ninguna en curso ni en cola.',
      '- PR #7 en johan/prueba: «Agregar botón de exportar», abierto hace 3 días, CI en rojo.',
    ]);
    expect(lineasDelArea('devsecops', { prs: [], decisiones: [], ahora: AHORA })).toContain('- No hay PRs abiertos.');
  });

  it('Gerencia (Juan) ve la bandeja; todas las áreas, las corridas reales de ahora y nunca una fase', () => {
    const g = lineasDelArea('gerencia', { prs: [], decisiones: [decision({ prioridad: 'urgente' }), decision({ id: 'd-2' })], ahora: AHORA });
    expect(g).toContain('- Bandeja: 2 decisiones esperan a Johan (1 urgente).');
    expect(lineasDelArea('revops', { prs: [], decisiones: [], ahora: AHORA, corridas: ['- c-9 en curso.'] })).toEqual(['- c-9 en curso.']);
    expect(lineasDelArea('revops', { prs: [], decisiones: [], ahora: AHORA }).join('\n')).not.toMatch(/fase/i);
  });
});

describe('historial de la conversación', () => {
  const m = (i: number, rol: Mensaje['rol'] = i % 2 ? 'coordinador' : 'gerente', texto = `mensaje ${i}`): Mensaje => ({ rol, texto, fecha: AHORA });

  it('viajan los últimos 6 mensajes; los anteriores quedan para el resumen', () => {
    const v = ventanaHistorial(Array.from({ length: 9 }, (_, i) => m(i)), PRESUPUESTO);
    expect(v.recientes.map((x) => x.texto)).toEqual(['mensaje 3', 'mensaje 4', 'mensaje 5', 'mensaje 6', 'mensaje 7', 'mensaje 8']);
    expect(v.anteriores.map((x) => x.texto)).toEqual(['mensaje 0', 'mensaje 1', 'mensaje 2']);
  });

  it('si los 6 no caben en el presupuesto del historial, los más viejos pasan al resumen', () => {
    const largos = Array.from({ length: 6 }, (_, i) => m(i, 'gerente', 'x'.repeat(800)));
    const v = ventanaHistorial(largos, PRESUPUESTO);
    expect(v.recientes.length).toBeLessThan(6);
    expect(v.recientes.length + v.anteriores.length).toBe(6);
    expect(estimarTokens(v.recientes.map((x) => x.texto).join('\n'))).toBeLessThanOrEqual(600);
  });

  it('se escribe con quién dijo qué, y el resumen de lo anterior primero', () => {
    const texto = formatearHistorial('Hablaron del lanzamiento.', [m(0), m(1)], 'Mariana');
    expect(texto).toBe('<resumen_anterior>\nHablaron del lanzamiento.\n</resumen_anterior>\n<mensajes>\nJohan: mensaje 0\nMariana: mensaje 1\n</mensajes>');
    expect(formatearHistorial(undefined, [], 'Mariana')).toBe('');
  });
});

describe('memoria', () => {
  const mem = (id: string, importancia: number, fecha: string, coordinadorId = 'mariana'): Memoria =>
    ({ id, coordinadorId, tipo: 'hecho', contenido: id, importancia, fecha });

  it('van las más relevantes de ese personaje: por importancia y, a igual importancia, las más recientes; máximo 8', () => {
    const ms = [
      mem('vieja-5', 5, '2026-09-01T09:00'), mem('nueva-3', 3, '2026-10-20T09:00'), mem('vieja-3', 3, '2026-10-01T09:00'),
      mem('otra', 5, '2026-10-20T09:00', 'luisa'), mem('nueva-1', 1, '2026-10-20T09:00'),
    ];
    expect(seleccionarMemorias(ms, 'mariana', 8).map((x) => x.id)).toEqual(['vieja-5', 'nueva-3', 'vieja-3', 'nueva-1']);
    expect(seleccionarMemorias(ms, 'mariana', 2).map((x) => x.id)).toEqual(['vieja-5', 'nueva-3']);
  });

  it('una decisión de Johan queda como memoria del coordinador afectado, con lo que eligió y el resultado', () => {
    const d = decision({ estado: 'archivada', eleccion: 'archivar', resueltaEn: AHORA, resultado: 'Archivada por Johan: vuelve si el PR recibe commits nuevos.', prioridad: 'alta' });
    expect(memoriaDeDecision(d, 'luisa', 'm-1')).toEqual({
      id: 'm-1', coordinadorId: 'luisa', tipo: 'decision', importancia: 3, fecha: AHORA,
      contenido: 'Johan eligió «Archivar» en «PR #7: Agregar botón de exportar». Archivada por Johan: vuelve si el PR recibe commits nuevos.',
    });
    expect(memoriaDeDecision({ ...d, prioridad: 'urgente' }, 'luisa', 'm-2').importancia).toBe(4);
    expect(memoriaDeDecision({ ...d, prioridad: 'media' }, 'luisa', 'm-3').importancia).toBe(2);
  });

  it('al cerrar una conversación: el resumen con su importancia y cada hecho clave aparte', () => {
    const ids = ['m-1', 'm-2', 'm-3'];
    const ms = memoriasDeResumen({ resumen: 'Johan quiere lanzar en noviembre.', hechos: ['Lanzamiento en noviembre', 'Presupuesto bajo'], importancia: 4 }, 'mariana', AHORA, () => ids.shift()!);
    expect(ms).toEqual([
      { id: 'm-1', coordinadorId: 'mariana', tipo: 'resumen', contenido: 'Johan quiere lanzar en noviembre.', importancia: 4, fecha: AHORA },
      { id: 'm-2', coordinadorId: 'mariana', tipo: 'hecho', contenido: 'Lanzamiento en noviembre', importancia: 3, fecha: AHORA },
      { id: 'm-3', coordinadorId: 'mariana', tipo: 'hecho', contenido: 'Presupuesto bajo', importancia: 3, fecha: AHORA },
    ]);
  });
});

describe('uso del plan: consumo propio de la fábrica en la semana', () => {
  const r = (fecha: string, cambios: Partial<RegistroConsumo> = {}): RegistroConsumo => ({
    fecha, uso: 'conversacion', personajeId: 'mariana', modelo: 'claude-sonnet-5-5', entrada: 1000, salida: 300, cacheEscritura: 200, cacheLectura: 5000, ...cambios,
  });

  it('cuentan entrada, salida y escritura de caché; las lecturas de caché van aparte', () => {
    expect(tokensQueCuentan(r(AHORA))).toBe(1500);
  });

  it('suma desde el lunes (hora de Bogotá) frente al tope, por uso y por personaje', () => {
    const registros = [
      r('2026-10-18T23:59'),                                                      // domingo anterior: no cuenta
      r('2026-10-19T00:00'),                                                      // lunes 00:00: cuenta
      r(AHORA, { uso: 'junta', personajeId: 'luisa' }),
      r(AHORA, { uso: 'memoria', personajeId: undefined, modelo: 'claude-haiku-5-5', entrada: 100, salida: 50, cacheEscritura: 0, cacheLectura: 0 }),
    ];
    expect(calcularConsumo(registros, AHORA, { tope: 10_000, pausa: 100 })).toEqual({
      semana: '2026-10-19T00:00', tope: 10_000, usados: 3150, porcentaje: 31.5, cacheLectura: 10_000,
      porUso: { conversacion: 1500, junta: 1500, memoria: 150 },
      porPersonaje: { mariana: 1500, luisa: 1500, fabrica: 150 },
      porDia: [1500, 3150 - 1500, 0, 0, 0, 0, 0],
      carrilesEnPausa: false,
    });
  });

  it('reparte el consumo por día de la semana, de lunes a domingo', () => {
    const c = calcularConsumo([r('2026-10-19T08:00'), r('2026-10-21T10:00'), r('2026-10-25T23:59'), r('2026-10-26T00:00')], '2026-10-25T23:59', { tope: 10_000, pausa: 100 });
    expect(c.porDia).toEqual([1500, 0, 1500, 0, 0, 0, 1500]);
  });

  it('al 100 % del tope quedan en pausa los carriles', () => {
    expect(calcularConsumo([r(AHORA)], AHORA, { tope: 1500, pausa: 100 }).carrilesEnPausa).toBe(true);
    expect(calcularConsumo([r(AHORA)], AHORA, { tope: 1501, pausa: 100 }).carrilesEnPausa).toBe(false);
    expect(calcularConsumo([], AHORA, { tope: 1000, pausa: 100 })).toMatchObject({ usados: 0, porcentaje: 0, carrilesEnPausa: false });
  });
});
