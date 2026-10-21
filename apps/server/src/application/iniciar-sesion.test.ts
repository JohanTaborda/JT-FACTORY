import { describe, expect, it } from 'vitest';
import { RelojFijo } from '../../test/dobles';
import { crearIniciarSesion } from './iniciar-sesion';

const montar = () => {
  const reloj = new RelojFijo();
  const iniciar = crearIniciarSesion({ reloj, verificar: (c) => c === 'correcta' });
  return { reloj, iniciar };
};

describe('caso de uso: iniciar sesión (solo Johan, solo contraseña)', () => {
  it('acepta la contraseña correcta y rechaza la incorrecta', () => {
    const { iniciar } = montar();
    expect(iniciar('incorrecta')).toEqual({ ok: false, motivo: 'incorrecta' });
    expect(iniciar('correcta')).toEqual({ ok: true });
  });

  it('después de 3 fallos espera cada vez más antes de volver a intentar', () => {
    const { reloj, iniciar } = montar();
    for (let i = 0; i < 3; i++) iniciar('mala');
    // El cuarto intento llega sin esperar: ni siquiera se verifica.
    expect(iniciar('correcta')).toEqual({ ok: false, motivo: 'espera', esperaSegundos: 1 });
    reloj.avanzarMs(1000);
    expect(iniciar('mala')).toEqual({ ok: false, motivo: 'incorrecta' });
    expect(iniciar('correcta')).toEqual({ ok: false, motivo: 'espera', esperaSegundos: 2 });
    reloj.avanzarMs(2000);
    expect(iniciar('correcta')).toEqual({ ok: true });
  });

  it('la espera tiene un tope de 5 minutos y un acierto la reinicia', () => {
    const { reloj, iniciar } = montar();
    for (let i = 0; i < 20; i++) { reloj.avanzarMs(600_000); iniciar('mala'); }
    expect(iniciar('correcta')).toEqual({ ok: false, motivo: 'espera', esperaSegundos: 300 });
    reloj.avanzarMs(300_000);
    expect(iniciar('correcta')).toEqual({ ok: true });
    expect(iniciar('mala')).toEqual({ ok: false, motivo: 'incorrecta' });
    expect(iniciar('correcta')).toEqual({ ok: true });
  });
});
