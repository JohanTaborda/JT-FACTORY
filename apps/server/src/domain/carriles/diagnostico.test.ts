import type { Carril, Corrida, RegistroPaso } from '@jt/shared';
import { describe, expect, it } from 'vitest';
import { aplicarDiagnostico, destinosDiagnostico, esFalloDeEntorno, historialDiagnostico, MAX_DIAGNOSTICOS, tocaDiagnostico, volverConPruebasCorregidas } from './diagnostico';
import { rutaDeCorrida } from './pasos';

const paso = (id: string, extra: Partial<Carril['pasos'][number]> = {}) => ({
  id, areaId: 'desarrollo' as const, agenteId: 'johnatan', modelo: 'sonnet' as const, herramientas: [], requiereAprobacion: false, obligatorio: true, ...extra,
});
const NUEVA: Carril = {
  id: 'nueva_funcion', nombre: 'Nueva función', topeSemanal: 3, maxOpcionales: 2,
  pasos: [
    paso('nf-brief', { areaId: 'gerencia', agenteId: 'juan' }),
    paso('nf-spec', { areaId: 'producto', agenteId: 'tiffanni' }),
    paso('nf-aprobacion', { areaId: 'gerencia', agenteId: 'johan', requiereAprobacion: true }),
    paso('nf-pruebas', { areaId: 'qa', agenteId: 'brayan' }),
    paso('nf-impl'),
    paso('nf-revision', { agenteId: 'asley' }),
    paso('nf-suite', { areaId: 'qa', agenteId: 'brayan' }),
    paso('nf-pr', { areaId: 'devsecops', agenteId: 'luisa' }),
    paso('nf-fusion', { areaId: 'gerencia', agenteId: 'johan', requiereAprobacion: true }),
  ],
};
const ruta = rutaDeCorrida(NUEVA);
const reg = (pasoId: string, agenteId: string, resultado: RegistroPaso['resultado'], resumen = 'Hecho.'): RegistroPaso => ({
  pasoId, agenteId, inicio: '2026-12-18T10:00', fin: '2026-12-18T10:05', resultado, resumen, archivos: [], tokens: 100,
});
const atascada = (extra: Partial<Corrida> = {}): Corrida => ({
  id: 'c-13', carrilId: 'nueva_funcion', pasoActual: 6, intentosPaso: 0, vueltas: 3, estado: 'esperando_aprobacion', tokens: 0, inicio: '2026-12-18T10:00',
  registro: [reg('nf-spec', 'tiffanni', 'ok'), reg('nf-pruebas', 'brayan', 'ok'), reg('nf-impl', 'camila', 'ok'), reg('nf-revision', 'asley', 'ok'), reg('nf-suite', 'brayan', 'rechazado', 'La compilación falla.')],
  ...extra,
});

describe('cuándo diagnostica Calidad', () => {
  it('un fallo del entorno (Docker, GitHub, tokens, red) no lo arregla ningún agente: va directo a Johan', () => {
    expect(esFalloDeEntorno('Cannot connect to the Docker daemon at unix:///var/run/docker.sock')).toBe(true);
    expect(esFalloDeEntorno('Falta GITHUB_TOKEN_AGENTES en el .env: la fábrica no puede abrir el PR.')).toBe(true);
    expect(esFalloDeEntorno('getaddrinfo ENOTFOUND github.com')).toBe(true);
    expect(esFalloDeEntorno('GitHub respondió 401: Bad credentials')).toBe(true);
    expect(esFalloDeEntorno('No cambió ningún archivo: la suite pasa, pero no hay código nuevo.')).toBe(false);
    expect(esFalloDeEntorno('La suite quedó en rojo:\nFAIL src/carrito.test.ts')).toBe(false);
  });

  it(`hasta ${MAX_DIAGNOSTICOS} diagnósticos por corrida; el siguiente atasco ya pregunta a Johan`, () => {
    expect(MAX_DIAGNOSTICOS).toBe(3);
    expect(tocaDiagnostico(atascada(), 'Volvió a Desarrollo 3 veces.')).toBe(true);
    expect(tocaDiagnostico(atascada({ diagnosticos: 2 }), 'x')).toBe(true);
    expect(tocaDiagnostico(atascada({ diagnosticos: 3 }), 'x')).toBe(false);
    expect(tocaDiagnostico(atascada(), 'Cannot connect to the Docker daemon')).toBe(false);
  });
});

describe('a quién puede mandar la corrida', () => {
  it('a los pasos que ya trabajaron hasta el atascado; nunca al brief, a una aprobación de Johan ni a la fusión', () => {
    expect(destinosDiagnostico(atascada(), ruta).map((p) => p.id)).toEqual(['nf-spec', 'nf-pruebas', 'nf-impl', 'nf-revision', 'nf-suite']);
  });

  it('sin los pasos que no trabajaron en esta corrida (una Corrección desde un hallazgo empieza en la prueba)', () => {
    const c = atascada({ registro: [reg('nf-pruebas', 'brayan', 'ok'), reg('nf-impl', 'camila', 'fallo')], pasoActual: 4 });
    expect(destinosDiagnostico(c, ruta).map((p) => p.id)).toEqual(['nf-pruebas', 'nf-impl']);
  });
});

describe('aplicar el diagnóstico', () => {
  it('la corrida va al paso responsable con las instrucciones de Brayan, intentos y vueltas en cero', () => {
    const c = aplicarDiagnostico(atascada({ diagnostico: { motivo: 'x' }, error: 'x' }), ruta, 'nf-spec', 'La spec pide un botón que el diseño no tiene.');
    expect(c).toMatchObject({ pasoActual: 1, pendiente: 'La spec pide un botón que el diseño no tiene.', intentosPaso: 0, vueltas: 0, estado: 'en_cola', diagnosticos: 1 });
    expect(c!.diagnostico).toBeUndefined();
    expect(c!.error).toBeUndefined();
  });

  it('un paso que no está entre los destinos (posterior, de Johan o inventado) no sirve', () => {
    expect(aplicarDiagnostico(atascada(), ruta, 'nf-pr', 'x')).toBeNull();
    expect(aplicarDiagnostico(atascada(), ruta, 'nf-aprobacion', 'x')).toBeNull();
    expect(aplicarDiagnostico(atascada(), ruta, 'nf-inventado', 'x')).toBeNull();
  });

  it('con las pruebas corregidas por Brayan, sigue Desarrollo: la última implementación antes del atasco', () => {
    const c = volverConPruebasCorregidas(atascada({ diagnosticos: 1 }), ruta, 'Quité la variable sin usar.');
    expect(c).toMatchObject({ pasoActual: 4, intentosPaso: 0, vueltas: 0, estado: 'en_cola', diagnosticos: 2 });
    expect(c.pendiente).toMatch(/Brayan corrigió las pruebas: Quité la variable sin usar\./);
  });
});

describe('historial para Brayan', () => {
  it('cada paso con quién lo hizo, cómo terminó y su resumen, del más viejo al más reciente', () => {
    const texto = historialDiagnostico(atascada(), (id) => ({ camila: 'Camila', brayan: 'Brayan', tiffanni: 'Tiffanni', asley: 'Asley' })[id] ?? id);
    expect(texto.split('\n')).toHaveLength(5);
    expect(texto).toContain('- nf-suite (Brayan): rechazado. La compilación falla.');
  });
});
