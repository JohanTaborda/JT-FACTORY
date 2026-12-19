import { describe, expect, it } from 'vitest';
import type { Metricas } from '@jt/shared';
import { ALERTAS, AHORA, decision, prGuardado } from '../../../test/datos';
import {
  alertaAccesoClaude, alertaAccesoGithub, alertaPrsEstancados, alertaTokenPorVencer, alertaUsoPlan, calcularNiveles, prioridadRevisarPr, prsEstancados,
  venceTokenClaude, vuelveAlerta,
} from './alerts';
import { calcularMetricas, FUENTES_PENDIENTES } from './metrics';

const base = (cambios: Partial<Metricas> = {}) => ({ ...calcularMetricas({ prs: [], decisiones: [] }, AHORA), ...cambios });
const niveles = (o: { metricas?: Metricas; prs?: ReturnType<typeof prGuardado>[]; decisiones?: ReturnType<typeof decision>[] }) =>
  calcularNiveles({ metricas: o.metricas ?? base(), prs: o.prs ?? [], decisiones: o.decisiones ?? [], corridas: [] }, AHORA, ALERTAS, FUENTES_PENDIENTES);

describe('prioridad de "Revisar PR"', () => {
  it('media mientras el PR lleva 2 días o menos; alta después', () => {
    expect(prioridadRevisarPr(prGuardado({ abierto: '2026-10-18T10:00' }), AHORA, ALERTAS)).toBe('media');
    expect(prioridadRevisarPr(prGuardado({ abierto: '2026-10-18T09:59' }), AHORA, ALERTAS)).toBe('alta');
  });
});

describe('reglas de color de los contadores', () => {
  it('sin nada pendiente ningún contador está en rojo ni en ámbar', () => {
    expect(Object.values(niveles({})).every((n) => n === null)).toBe(true);
  });

  it('Fecha y hora y Entregado nunca se ponen en rojo', () => {
    const n = niveles({ metricas: base({ entregadoSemana: 0 }), decisiones: [decision({ prioridad: 'urgente' })] });
    expect(n.fecha).toBeNull();
    expect(n.entregado).toBeNull();
  });

  it('PRs por revisar: rojo si alguno abierto lleva más de 2 días', () => {
    const viejo = prGuardado({ abierto: '2026-10-18T09:59' });
    expect(niveles({ metricas: base({ prsPorRevisar: 1 }), prs: [viejo] }).prs).toBe('rojo');
    expect(niveles({ metricas: base({ prsPorRevisar: 1 }), prs: [prGuardado({ abierto: '2026-10-18T10:00' })] }).prs).toBeNull();
    expect(niveles({ prs: [prGuardado({ ...viejo, borrador: true })] }).prs).toBeNull();
  });

  it('Esperan a Johan: ámbar con pendientes normales; rojo con una urgente o de más de 24 h', () => {
    expect(niveles({ decisiones: [decision()] }).esperan).toBe('ambar');
    expect(niveles({ decisiones: [decision({ prioridad: 'urgente' })] }).esperan).toBe('rojo');
    expect(niveles({ decisiones: [decision({ creada: '2026-10-19T09:59' })] }).esperan).toBe('rojo');
    expect(niveles({ decisiones: [decision({ creada: '2026-10-19T10:00' })] }).esperan).toBe('ambar');
    expect(niveles({ decisiones: [decision({ estado: 'archivada', prioridad: 'urgente' })] }).esperan).toBeNull();
  });

  it('los contadores sin fuente conectada no se colorean aunque su valor lo pida', () => {
    const n = niveles({ metricas: base({ erroresProduccion: 3, hallazgosCriticos: 1, usoPlanSemana: 95 }) });
    expect([n.curso, n.errores]).toEqual([null, null]);
    expect(n.hallazgos).toBe('rojo');                   // Hallazgos abiertos ya tiene fuente (fase 13)
    expect(n.uso).toBe('rojo');                         // Uso del plan ya tiene fuente (fase 9)
    const conectadas = calcularNiveles(
      { metricas: base({ erroresProduccion: 3, hallazgosCriticos: 1, usoPlanSemana: 95 }), prs: [], decisiones: [], corridas: [] }, AHORA, ALERTAS, {});
    expect([conectadas.errores, conectadas.hallazgos, conectadas.uso]).toEqual(['rojo', 'rojo', 'rojo']);
  });
});

describe('alerta de PRs estancados', () => {
  const viejo = (numero: number, abierto: string, cambios = {}) =>
    prGuardado({ numero, abierto, url: `https://github.com/johan/prueba/pull/${numero}`, titulo: `PR ${numero}`, ...cambios });

  it('solo cuentan los PRs abiertos, sin borrador, que pasan el umbral de días; del más viejo al más nuevo', () => {
    const prs = [
      viejo(1, '2026-10-17T10:00'),
      viejo(2, '2026-10-18T10:00'),                         // justo 2 días: todavía no
      viejo(3, '2026-10-15T10:00'),
      viejo(4, '2026-10-10T10:00', { borrador: true }),
      viejo(5, '2026-10-10T10:00', { estado: 'fusionado' }),
    ];
    expect(prsEstancados(prs, AHORA, ALERTAS).map((p) => p.numero)).toEqual([3, 1]);
  });

  it('es UNA alerta que agrupa los PRs, con su enlace a GitHub cada uno', () => {
    const a = alertaPrsEstancados([viejo(1, '2026-10-17T10:00'), viejo(3, '2026-10-15T10:00')], AHORA, ALERTAS)!;
    expect(a).toMatchObject({ clave: 'prs_estancados', titulo: '2 PRs llevan más de 2 días esperando', prioridad: 'alta', areaOrigenId: 'devsecops' });
    expect(a.enlaces).toEqual([
      { texto: 'johan/prueba#3 · PR 3 · 5 días', url: 'https://github.com/johan/prueba/pull/3' },
      { texto: 'johan/prueba#1 · PR 1 · 3 días', url: 'https://github.com/johan/prueba/pull/1' },
    ]);
    expect(a.condicion.split('\n').sort()).toEqual(['https://github.com/johan/prueba/pull/1', 'https://github.com/johan/prueba/pull/3']);
  });

  it('en singular con un solo PR, y sin alerta si no hay ninguno', () => {
    expect(alertaPrsEstancados([viejo(1, '2026-10-17T10:00')], AHORA, ALERTAS)!.titulo).toBe('1 PR lleva más de 2 días esperando');
    expect(alertaPrsEstancados([viejo(2, '2026-10-19T10:00')], AHORA, ALERTAS)).toBeNull();
  });
});

describe('alertas del token de GitHub', () => {
  it('token inválido (401): alerta urgente inmediata', () => {
    const a = alertaAccesoGithub({ estado: 'invalido', huella: 'h1' })!;
    expect(a).toMatchObject({ clave: 'token_github_acceso', prioridad: 'urgente', condicion: 'invalido:h1' });
    expect(a.titulo).toContain('rechaza el token');
  });

  it('sin acceso (403): alerta urgente con los repositorios que no puede leer', () => {
    const a = alertaAccesoGithub({ estado: 'sin_acceso', huella: 'h1', sinAcceso: ['johan/b', 'johan/a'] })!;
    expect(a).toMatchObject({ clave: 'token_github_acceso', prioridad: 'urgente' });
    expect(a.contexto).toContain('johan/a, johan/b');
    expect(a.condicion.split('\n')).toEqual(['sin_acceso:h1:johan/a', 'sin_acceso:h1:johan/b']);
  });

  it('con el token funcionando no hay alerta de acceso', () => {
    expect(alertaAccesoGithub({ estado: 'ok', huella: 'h1' })).toBeNull();
  });

  it('por vencer: aviso con menos de 30 días; alta con 7 días o menos', () => {
    expect(alertaTokenPorVencer('github', { huella: 'h1', vence: '2026-11-19T10:00' }, AHORA, ALERTAS)).toBeNull();   // 30 días justos
    const a = alertaTokenPorVencer('github', { huella: 'h1', vence: '2026-11-19T09:59' }, AHORA, ALERTAS)!;
    expect(a).toMatchObject({ clave: 'token_github_vence', prioridad: 'media', titulo: 'El token de GitHub vence en 29 días', condicion: 'h1:2026-11-19T09:59' });
    expect(alertaTokenPorVencer('github', { huella: 'h1', vence: '2026-10-27T10:00' }, AHORA, ALERTAS)!.prioridad).toBe('alta');
    expect(alertaTokenPorVencer('github', { huella: 'h1', vence: '2026-10-20T20:00' }, AHORA, ALERTAS)!.titulo).toBe('El token de GitHub vence en menos de un día');
  });

  it('sin fecha de vencimiento o ya vencido no avisa (vencido, GitHub lo rechaza y salta la alerta de acceso)', () => {
    expect(alertaTokenPorVencer('github', { huella: 'h1' }, AHORA, ALERTAS)).toBeNull();
    expect(alertaTokenPorVencer('github', { huella: 'h1', vence: '2026-10-19T10:00' }, AHORA, ALERTAS)).toBeNull();
  });
});

describe('reglas que reciben datos en la fase 9', () => {
  it('token de Claude por vencer: la misma regla, con su propia clave', () => {
    const a = alertaTokenPorVencer('claude', { huella: 'c1', vence: '2026-11-01T10:00' }, AHORA, ALERTAS)!;
    expect(a).toMatchObject({ clave: 'token_claude_vence', titulo: 'El token del plan de Claude vence en 12 días' });
    expect(a.contexto).toContain('claude setup-token');
  });

  it('uso del plan: nada hasta el 80 %; aviso al pasar del 80 %; pausa de los carriles al 100 %', () => {
    const semana = '2026-10-19T00:00';
    expect(alertaUsoPlan(80, semana, ALERTAS)).toBeNull();
    expect(alertaUsoPlan(81, semana, ALERTAS)).toMatchObject({ clave: 'uso_plan', prioridad: 'alta', pausar: false, condicion: `${semana}:aviso` });
    expect(alertaUsoPlan(100, semana, ALERTAS)).toMatchObject({ clave: 'uso_plan', prioridad: 'urgente', pausar: true, condicion: `${semana}:pausa` });
    expect(alertaUsoPlan(120, semana, ALERTAS)!.titulo).toContain('carriles en pausa');
  });
});

describe('una alerta archivada o atendida no vuelve mientras su condición no cambie', () => {
  const nueva = (condicion: string) => ({ clave: 'x', condicion, titulo: '', contexto: '', prioridad: 'alta' as const, areaOrigenId: 'devsecops' as const });

  it('misma condición o una parte de ella (un PR se fusionó): no vuelve', () => {
    expect(vuelveAlerta({ clave: 'x', condicion: 'a\nb' }, nueva('a\nb'))).toBe(false);
    expect(vuelveAlerta({ clave: 'x', condicion: 'a\nb' }, nueva('a'))).toBe(false);
  });

  it('algo nuevo en la condición (otro PR pasa el umbral, otro token): vuelve', () => {
    expect(vuelveAlerta({ clave: 'x', condicion: 'a\nb' }, nueva('a\nc'))).toBe(true);
    expect(vuelveAlerta({ clave: 'x', condicion: 'invalido:h1' }, nueva('invalido:h2'))).toBe(true);
    expect(vuelveAlerta(undefined, nueva('a'))).toBe(true);
  });
});

describe('alertas del token de Claude', () => {
  it('vence un año después de CLAUDE_TOKEN_FECHA (la fecha en que se generó)', () => {
    expect(venceTokenClaude('2026-10-20')).toBe('2027-10-20T00:00');
    expect(venceTokenClaude('2028-02-29')).toBe('2029-03-01T00:00');
    expect(venceTokenClaude('no es fecha')).toBeUndefined();
    expect(venceTokenClaude(undefined)).toBeUndefined();
  });

  it('token inválido: alerta urgente inmediata, con la huella como condición', () => {
    const a = alertaAccesoClaude({ estado: 'invalido', huella: 'c1' })!;
    expect(a).toMatchObject({ clave: 'token_claude_acceso', prioridad: 'urgente', condicion: 'invalido:c1' });
    expect(a.titulo).toBe('Claude rechaza el token del plan');
    expect(a.contexto).toContain('claude setup-token');
  });

  it('ANTHROPIC_API_KEY en el entorno: la IA queda desactivada y lo dice claro', () => {
    const a = alertaAccesoClaude({ estado: 'api_key', huella: 'c1' })!;
    expect(a).toMatchObject({ clave: 'token_claude_acceso', prioridad: 'urgente', condicion: 'api_key' });
    expect(a.titulo).toContain('ANTHROPIC_API_KEY');
    expect(a.contexto).toContain('prioridad sobre el token del plan');
  });

  it('con el token funcionando no hay alerta de acceso', () => {
    expect(alertaAccesoClaude({ estado: 'ok', huella: 'c1' })).toBeNull();
  });
});
