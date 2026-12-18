import { accionPendiente, esquemaAuditoriaIA, esquemaHallazgoSentryIA } from '@jt/shared';
import { describe, expect, it } from 'vitest';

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
