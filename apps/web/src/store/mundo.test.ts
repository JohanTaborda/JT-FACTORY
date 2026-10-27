import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fotoMock } from '@/mock';
import { textoContadores } from '@/ui/contadores';
import { avisoSinConexion, MARGEN_SIN_CONEXION_MS, useMundo } from './mundo';

const m = () => useMundo.getState();

/** La oficina con datos: la foto de ejemplo, con un chat, una junta terminada, registro y opinión. */
function cargar() {
  m().cargarFoto({ ...fotoMock(), repos: ['JohanTaborda/factory-pruebas'], consumo: { semana: 10, tope: 100, porcentaje: 10, porUso: [], porPersonaje: [] } as never });
  m().agregarMensaje('asley', { autorId: 'johan', texto: 'Hola', fecha: '2026-10-27T09:00' } as never);
  m().aplicar({ tipo: 'junta.actualizada', junta: { id: 'j-1', participantes: ['asley'], estado: 'terminada', mensajes: [], inicio: '2026-10-27T08:00' } });
  m().agregarOpinion('asley', { veredicto: 'a favor' } as never);
}

/** Lo que vino del servidor, para comparar antes y después. */
const datos = () => {
  const s = m();
  return {
    personajes: Object.keys(s.personajes).length, decisiones: s.decisiones.length, actividad: s.actividad.length, prs: s.prs.length,
    repos: s.repos.length, conversaciones: Object.keys(s.conversaciones).length, juntas: s.juntasTerminadas.length,
    peticiones: s.peticiones.length, corridas: s.corridas.length, hallazgos: s.hallazgos.length, issues: s.issues.length,
    registro: Object.keys(s.registro).length, opiniones: Object.keys(s.opiniones).length,
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  useMundo.setState(useMundo.getInitialState(), true);
});
afterEach(() => {
  m().olvidarServidor();
  vi.useRealTimers();
});

describe('sin conexión con el servidor', () => {
  it('el margen es de unos 10 segundos', () => {
    expect(MARGEN_SIN_CONEXION_MS).toBe(10_000);
  });

  it('un corte breve cambia la insignia de inmediato, pero mantiene los datos durante el margen', () => {
    cargar();
    const antes = datos();
    expect(Object.values(antes).every((n) => n > 0)).toBe(true);

    m().perderConexion();
    expect(m().conexion).toBe('sin_conexion');
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS - 1);
    expect(datos()).toEqual(antes);
    expect(m().cargado).toBe(true);
    expect(avisoSinConexion(m())).toBe(false);
  });

  it('pasado el margen sin reconectar, borra de la memoria todo lo que vino del servidor', () => {
    cargar();
    m().aplicar({ tipo: 'personaje.estado', id: 'asley', estado: 'en_junta' });
    m().perderConexion();
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS);

    const s = m();
    expect(s.cargado).toBe(false);
    expect(Object.values(datos()).every((n) => n === 0)).toBe(true);
    expect(s.junta).toBeNull();
    expect(s.ahora).toEqual({});
    expect(s.puestoBase).toEqual({});
    expect(s.previoJunta).toEqual({});
    expect(s.diferido).toEqual({});
    expect(s.consumo).toBeNull();
    expect(s.niveles).toBeNull();
    expect(s.pendientes).toEqual({});
    expect(s.ritmo).toEqual([]);
    expect(s.areas).toEqual([]);
    expect(s.costos.costos).toEqual([]);
    expect(s.metricas).toEqual(useMundo.getInitialState().metricas);
  });

  it('después del borrado se ve el aviso «No hay conexión», no la consulta de la sesión', () => {
    cargar();
    m().perderConexion();
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS);
    // No está consultando la sesión: la última respuesta fue válida y solo falta el servidor.
    expect(m().sesion).toBe('activa');
    expect(m().conexion).toBe('sin_conexion');
    expect(avisoSinConexion(m())).toBe(true);
  });

  it('los reintentos fallidos durante el margen no lo alargan ni lo cancelan', () => {
    cargar();
    m().perderConexion();
    vi.advanceTimersByTime(6000);
    m().setConexion('sin_conexion'); // el reintento no llegó al servidor
    m().perderConexion(); // otro cierre del socket
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS - 6000);
    expect(m().cargado).toBe(false);
  });

  it('si reconecta antes del margen, no borra nada', () => {
    cargar();
    m().perderConexion();
    vi.advanceTimersByTime(4000);
    m().setConexion('en_linea');
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS * 3);
    expect(m().cargado).toBe(true);
    expect(datos().personajes).toBeGreaterThan(0);
  });

  it('al reconectar con el estado completo, cancela el borrado pendiente', () => {
    cargar();
    m().perderConexion();
    vi.advanceTimersByTime(4000);
    cargar();
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS * 3);
    expect(m().cargado).toBe(true);
    expect(m().conexion).toBe('en_linea');
  });

  it('al reconectar después del borrado, vuelve a cargar el estado completo y quita el aviso', () => {
    cargar();
    m().perderConexion();
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS);
    cargar();
    expect(m().cargado).toBe(true);
    expect(Object.values(datos()).every((n) => n > 0)).toBe(true);
    expect(avisoSinConexion(m())).toBe(false);
  });

  it('el modo Demostración (sin servidor) nunca borra: solo cambia la insignia', () => {
    cargar();
    m().setConexion('sin_conexion');
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS * 3);
    expect(m().cargado).toBe(true);
    expect(datos().personajes).toBeGreaterThan(0);
  });
});

describe('sesión que ya no es válida', () => {
  it('un 401 o cerrar sesión borra de inmediato y pide iniciar sesión, sin el aviso de conexión', () => {
    cargar();
    m().setSesion('requerida');
    expect(m().cargado).toBe(false);
    expect(Object.values(datos()).every((n) => n === 0)).toBe(true);
    expect(m().sesion).toBe('requerida');
    expect(avisoSinConexion({ ...m(), conexion: 'sin_conexion' })).toBe(false);
  });

  it('un 401 durante el margen borra sin esperar y cancela el borrado programado', () => {
    cargar();
    m().perderConexion();
    m().setSesion('requerida');
    expect(m().cargado).toBe(false);
    cargar(); // entra de nuevo antes de que venza el margen viejo
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS * 2);
    expect(m().cargado).toBe(true);
  });
});

describe('contadores', () => {
  const CONTADORES = ['curso', 'prs', 'entregado', 'errores', 'hallazgos', 'uso', 'esperan'] as const;

  it('sin datos del servidor muestran «—», nunca 0', () => {
    for (const s of [useMundo.getInitialState(), m()]) {
      const t = textoContadores(s);
      for (const id of CONTADORES) expect(t[id]).toEqual({ valor: '—' });
    }
  });

  it('después del borrado por falta de conexión vuelven a «—»', () => {
    cargar();
    m().perderConexion();
    vi.advanceTimersByTime(MARGEN_SIN_CONEXION_MS);
    const t = textoContadores(m());
    for (const id of CONTADORES) expect(t[id]).toEqual({ valor: '—' });
  });

  it('con datos muestran los valores reales, aunque sean 0', () => {
    m().cargarFoto({ ...fotoMock(), metricas: { ...useMundo.getInitialState().metricas, prsPorRevisar: 3, prMasAntiguoDias: 2, usoPlanSemana: 0 } });
    const t = textoContadores(m());
    expect(t.curso).toEqual({ valor: '0', extra: '· 0 en cola' });
    expect(t.prs).toEqual({ valor: '3', extra: '· 2 d' });
    expect(t.errores).toEqual({ valor: '0', extra: '· 0 usuarios' });
    expect(t.uso).toEqual({ valor: '0%' });
    expect(t.hallazgos).toEqual({ valor: '0' });
  });

  it('una fuente que se conecta en una fase posterior muestra «—»', () => {
    m().cargarFoto({ ...fotoMock(), pendientes: { errores: 13 } });
    expect(textoContadores(m()).errores).toEqual({ valor: '—' });
  });
});
