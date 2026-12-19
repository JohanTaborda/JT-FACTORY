import type { Hallazgo } from '@jt/shared';
import { accionPendiente, esquemaAuditoriaIA, esquemaHallazgoSentryIA } from '@jt/shared';
import { describe, expect, it } from 'vitest';
import { abiertos, criticos, decisionDeHallazgo, huella, llevaTarjeta, sinRepetidos, tocaRevision, type HallazgoNuevo } from './auditoria';

const hallazgo = (extra: Record<string, unknown> = {}) => ({
  severidad: 'media', titulo: 'El total no suma el envío', especialista: 'johnatan',
  detalle: 'Qué pasa: el total del carrito ignora el costo de envío. Evidencia: src/carrito.ts:42.', ...extra,
});

describe('tipos y esquemas compartidos de los hallazgos', () => {
  it('las acciones de los hallazgos ya funcionan', () => {
    expect(accionPendiente('hallazgo', 'abrir_correccion')).toBeNull();
    expect(accionPendiente('hallazgo', 'descartar_hallazgo')).toBeNull();
  });

  it('la revisión de Martín: hasta 20 hallazgos con línea desde 1', () => {
    expect(esquemaAuditoriaIA.safeParse({ hallazgos: [hallazgo({ archivo: 'src/carrito.ts', linea: 42 })], resumen: 'Un hallazgo.' }).success).toBe(true);
    expect(esquemaAuditoriaIA.safeParse({ hallazgos: [hallazgo({ linea: 0 })], resumen: 'x' }).success).toBe(false);
    expect(esquemaAuditoriaIA.safeParse({ hallazgos: Array.from({ length: 21 }, () => hallazgo()), resumen: 'x' }).success).toBe(false);
    expect(esquemaAuditoriaIA.safeParse({ hallazgos: [], resumen: 'Sin problemas.' }).success).toBe(true);
  });

  it('un hallazgo de Sentry nunca es de severidad baja', () => {
    expect(esquemaHallazgoSentryIA.safeParse(hallazgo()).success).toBe(true);
    expect(esquemaHallazgoSentryIA.safeParse(hallazgo({ severidad: 'baja' })).success).toBe(false);
  });
});


const REPO = 'JohanTaborda/factory-pruebas';
const guardado = (extra: Partial<Hallazgo> = {}): Hallazgo => ({
  id: 'h-1', origen: 'auditoria', severidad: 'media', titulo: 'El total no suma el envío', detalle: 'x'.repeat(40),
  repo: REPO, archivo: 'src/carrito.ts', linea: 42, estado: 'nuevo', fecha: '2026-12-10T09:00', ...extra,
});
const nuevo = (extra: Partial<HallazgoNuevo> = {}): HallazgoNuevo => ({
  severidad: 'media', titulo: 'El total no suma el envío', detalle: 'x'.repeat(40), repo: REPO, archivo: 'src/carrito.ts', especialista: 'johnatan', ...extra,
});

describe('cuándo toca la revisión semanal', () => {
  it('la primera vez siempre toca', () => {
    expect(tocaRevision(null, '2026-12-18T09:00', 7)).toBe(true);
  });
  it('toca cuando pasaron los días del intervalo, no antes', () => {
    expect(tocaRevision('2026-12-11T10:00', '2026-12-18T09:59', 7)).toBe(false);
    expect(tocaRevision('2026-12-11T10:00', '2026-12-18T10:00', 7)).toBe(true);
  });
});

describe('hallazgos sin repetir', () => {
  it('la huella ignora tildes, mayúsculas y signos', () => {
    expect(huella({ repo: REPO, archivo: 'src/carrito.ts', titulo: 'El total NO suma el envío.' }))
      .toBe(huella({ repo: REPO, archivo: 'src/carrito.ts', titulo: 'el total no suma el envio' }));
    expect(huella({ repo: REPO, archivo: 'src/otro.ts', titulo: 'El total no suma el envío' }))
      .not.toBe(huella({ repo: REPO, archivo: 'src/carrito.ts', titulo: 'El total no suma el envío' }));
  });
  it('no repite uno abierto, aprobado o descartado, ni dos iguales de la misma revisión', () => {
    for (const estado of ['nuevo', 'aprobado', 'descartado'] as const) {
      expect(sinRepetidos([nuevo({ titulo: 'El total no suma el ENVÍO' })], [guardado({ estado })]), estado).toEqual([]);
    }
    expect(sinRepetidos([nuevo(), nuevo()], [])).toHaveLength(1);
  });
  it('uno corregido sí puede volver si reaparece', () => {
    expect(sinRepetidos([nuevo()], [guardado({ estado: 'corregido' })])).toHaveLength(1);
  });
});

describe('tarjetas y contadores', () => {
  it('solo media, alta y crítica llevan tarjeta', () => {
    expect([llevaTarjeta('baja'), llevaTarjeta('media'), llevaTarjeta('alta'), llevaTarjeta('critica')]).toEqual([false, true, true, true]);
  });
  it('la tarjeta del hallazgo: Aprobar corrección y Descartar; urgente si es crítico', () => {
    const d = decisionDeHallazgo(guardado({ severidad: 'critica' }), 'd-1', '2026-12-18T09:00');
    expect(d).toMatchObject({ id: 'd-1', tipo: 'hallazgo', areaOrigenId: 'auditoria', hallazgoId: 'h-1', prioridad: 'urgente', estado: 'pendiente', creada: '2026-12-18T09:00' });
    expect(d.opciones.map((o) => o.accion)).toEqual(['abrir_correccion', 'descartar_hallazgo']);
    expect(d.titulo).toContain('El total no suma el envío');
    expect(decisionDeHallazgo(guardado({ severidad: 'alta' }), 'd-2', '2026-12-18T09:00').prioridad).toBe('alta');
    expect(decisionDeHallazgo(guardado(), 'd-3', '2026-12-18T09:00').prioridad).toBe('media');
  });
  it('abiertos son los nuevos y los aprobados (en corrección); críticos, los abiertos críticos', () => {
    const hs = [guardado({ id: 'a' }), guardado({ id: 'b', estado: 'aprobado', severidad: 'critica' }), guardado({ id: 'c', estado: 'descartado', severidad: 'critica' }), guardado({ id: 'd', estado: 'corregido' })];
    expect(abiertos(hs).map((h) => h.id)).toEqual(['a', 'b']);
    expect(criticos(hs).map((h) => h.id)).toEqual(['b']);
  });
});
