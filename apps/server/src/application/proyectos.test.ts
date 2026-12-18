import { describe, expect, it } from 'vitest';
import type { Corrida, Peticion } from '@jt/shared';
import { AlmacenMemoria, CopiasFalsas, PublicadorMemoria, VistaFalsa } from '../../test/dobles';
import { crearProyectos, NOMBRE_VISTA } from './proyectos';
import { AJUSTE_SEGUIDOS } from './seguimiento-repos';

const CON_MODO = { fabrica: '{"vistaPrevia":"npx vite --host 0.0.0.0 --port {puerto} --strictPort"}', packageJson: '{}', bloqueos: ['package-lock.json'] };
const SIN_MODO = { packageJson: '{"scripts":{"dev":"vite"}}', bloqueos: ['package-lock.json'] };
const COMMIT = { sha: 'abc1234', mensaje: 'Merge pull request #11', fecha: '2026-12-17T15:00:00Z' };

function montar() {
  const almacen = new AlmacenMemoria();
  const publicador = new PublicadorMemoria();
  const copias = new CopiasFalsas();
  const vista = new VistaFalsa();
  almacen.ajustes[AJUSTE_SEGUIDOS] = ['JohanTaborda/tienda', 'JohanTaborda/teslo'];
  copias.info['JohanTaborda/tienda'] = { carpeta: 'C:/corridas/tienda/proyecto', commit: COMMIT };
  copias.archivosPorCarpeta['C:/corridas/tienda/proyecto'] = CON_MODO;
  copias.archivos = SIN_MODO;
  const proyectos = crearProyectos({ almacen, publicador, copias, vista, puerto: 5180, esperar: async () => {}, limiteMs: 10_000, intervaloMs: 1000 });
  return { almacen, publicador, copias, vista, proyectos };
}

const corridaConPr = (o: Partial<Corrida> = {}): Corrida => ({
  id: 'c-7', carrilId: 'correccion', peticionId: 'p-7', estado: 'esperando_aprobacion', pasoActual: 6, inicio: '2026-12-17T14:00:00Z',
  repo: 'JohanTaborda/tienda', rama: 'bugfix/corrida-7-x', carpeta: 'C:/corridas/tienda/corrida-7-x',
  prNumero: 11, prUrl: 'https://github.com/JohanTaborda/tienda/pull/11', ...o,
} as Corrida);

describe('la lista de la pantalla de Proyectos', () => {
  it('trae cada repositorio en seguimiento (con o sin carpeta) y las corridas con PR abierto', async () => {
    const s = montar();
    s.almacen.peticiones.push({ id: 'p-7', texto: 'La taza sube al agregar café', fecha: '2026-12-17T14:00:00Z' } as Peticion);
    s.almacen.corridas.push(corridaConPr(), corridaConPr({ id: 'c-6', estado: 'terminada', carpeta: 'C:/corridas/tienda/corrida-6' }));
    const { proyectos, vista } = await s.proyectos.listar();
    expect(vista).toEqual({ estado: 'apagada' });
    expect(proyectos).toEqual([
      { id: 'p:JohanTaborda/tienda', tipo: 'proyecto', repo: 'JohanTaborda/tienda', enCarpeta: true, modoEjemplo: true, commit: COMMIT },
      { id: 'p:JohanTaborda/teslo', tipo: 'proyecto', repo: 'JohanTaborda/teslo', enCarpeta: false, modoEjemplo: false },
      { id: 'c:c-7', tipo: 'corrida', repo: 'JohanTaborda/tienda', enCarpeta: true, modoEjemplo: false, corridaId: 'c-7', prNumero: 11, prUrl: 'https://github.com/JohanTaborda/tienda/pull/11', titulo: 'La taza sube al agregar café' },
    ]);
  });

  it('Traer de GitHub crea la carpeta proyecto de un repositorio en seguimiento; otro repositorio no', async () => {
    const s = montar();
    await expect(s.proyectos.traer('JohanTaborda/ajeno')).rejects.toThrow(/no está en el seguimiento/);
    s.copias.actualizarProyecto = async (repo: string) => {
      s.copias.info[repo] = { carpeta: 'C:/corridas/teslo/proyecto', commit: COMMIT };
      return 'clonado';
    };
    expect(await s.proyectos.traer('JohanTaborda/teslo')).toMatchObject({ id: 'p:JohanTaborda/teslo', enCarpeta: true, commit: COMMIT });
  });
});

describe('la vista previa', () => {
  it('arranca en Docker con el modo de ejemplo, sin secretos, y avisa cuando responde', async () => {
    const s = montar();
    s.vista.respondeTras = 2;
    expect(await s.proyectos.abrir('p:JohanTaborda/tienda')).toMatchObject({ estado: 'arrancando', proyectoId: 'p:JohanTaborda/tienda' });
    expect(s.vista.arrancadas).toEqual([{
      nombre: NOMBRE_VISTA, carpeta: 'C:/corridas/tienda/proyecto', imagen: 'node:24-bookworm',
      comando: "if [ -f node_modules/.jtf-bloqueo ] && cmp -s package-lock.json node_modules/.jtf-bloqueo; then echo 'Dependencias al día: no se reinstalan.'; else npm ci && cp package-lock.json node_modules/.jtf-bloqueo; fi && npx vite --host 0.0.0.0 --port 5180 --strictPort", volumen: 'jtf-p-tienda-nm', puerto: 5180,
    }]);
    await s.proyectos.esperar();
    expect(s.proyectos.estado()).toEqual({ estado: 'lista', proyectoId: 'p:JohanTaborda/tienda', url: 'http://localhost:5180' });
    // Mientras arranca, la salida de Docker llega una vez por cada cambio.
    const estados = s.publicador.mensajes.flatMap((m) => (m.tipo === 'vista.estado' ? [m.vista] : []));
    expect(estados.map((e) => e.estado)).toEqual(['arrancando', 'arrancando', 'lista']);
    expect(estados[1].salida).toBe('instalando…');
  });

  it('antes de arrancar trae develop de GitHub: un cambio fusionado a mano ya cuenta', async () => {
    const s = montar();
    s.copias.archivosPorCarpeta['C:/corridas/tienda/proyecto'] = SIN_MODO;
    // develop ya tiene vistaPrevia en GitHub, pero la carpeta local todavía no.
    s.copias.actualizarProyecto = async (repo: string) => {
      s.copias.proyectos.push(repo);
      s.copias.archivosPorCarpeta['C:/corridas/tienda/proyecto'] = CON_MODO;
      return 'actualizado';
    };
    expect(await s.proyectos.abrir('p:JohanTaborda/tienda')).toMatchObject({ estado: 'arrancando' });
    expect(s.copias.proyectos).toEqual(['JohanTaborda/tienda']);
  });

  it('si no puede traer develop, arranca con lo que hay en la carpeta', async () => {
    const s = montar();
    s.copias.actualizarProyecto = async () => { throw new Error('sin red'); };
    expect(await s.proyectos.abrir('p:JohanTaborda/tienda')).toMatchObject({ estado: 'arrancando' });
  });

  it('la copia de una corrida no se actualiza desde develop', async () => {
    const s = montar();
    s.almacen.corridas.push(corridaConPr());
    await s.proyectos.abrir('c:c-7');
    expect(s.copias.proyectos).toEqual([]);
  });

  it('un proyecto sin modo de ejemplo no se arranca', async () => {
    const s = montar();
    s.copias.archivosPorCarpeta['C:/corridas/tienda/proyecto'] = SIN_MODO;
    expect(await s.proyectos.abrir('p:JohanTaborda/tienda')).toEqual({ estado: 'sin_modo', proyectoId: 'p:JohanTaborda/tienda' });
    expect(s.vista.arrancadas).toHaveLength(0);
  });

  it('la copia de una corrida usa el volumen de la corrida', async () => {
    const s = montar();
    s.almacen.corridas.push(corridaConPr());
    s.copias.archivosPorCarpeta['C:/corridas/tienda/corrida-7-x'] = CON_MODO;
    await s.proyectos.abrir('c:c-7');
    expect(s.vista.arrancadas[0]).toMatchObject({ carpeta: 'C:/corridas/tienda/corrida-7-x', volumen: 'jtf-c-7-nm' });
  });

  it('abrir otro proyecto detiene el anterior; la espera vieja no pisa el estado nuevo', async () => {
    const s = montar();
    s.copias.info['JohanTaborda/teslo'] = { carpeta: 'C:/corridas/teslo/proyecto', commit: COMMIT };
    s.copias.archivosPorCarpeta['C:/corridas/teslo/proyecto'] = CON_MODO;
    s.vista.respondeTras = Infinity;
    await s.proyectos.abrir('p:JohanTaborda/tienda');
    s.vista.respondeTras = 0;
    await s.proyectos.abrir('p:JohanTaborda/teslo');
    await s.proyectos.esperar();
    expect(s.vista.detenidas).toEqual([NOMBRE_VISTA, NOMBRE_VISTA]);
    expect(s.proyectos.estado()).toMatchObject({ estado: 'lista', proyectoId: 'p:JohanTaborda/teslo' });
  });

  it('si el contenedor se detiene, queda en error con su salida', async () => {
    const s = montar();
    s.vista.respondeTras = Infinity;
    s.vista.sigueCorriendo = false;
    s.vista.texto = 'npm ERR! missing script: dev';
    await s.proyectos.abrir('p:JohanTaborda/tienda');
    await s.proyectos.esperar();
    expect(s.proyectos.estado()).toMatchObject({ estado: 'error', error: expect.stringMatching(/se detuvo/), salida: 'npm ERR! missing script: dev' });
  });

  it('si no responde a tiempo, la detiene y queda en error', async () => {
    const s = montar();
    s.vista.respondeTras = Infinity;
    await s.proyectos.abrir('p:JohanTaborda/tienda');
    await s.proyectos.esperar();
    expect(s.proyectos.estado()).toMatchObject({ estado: 'error', error: expect.stringMatching(/no respondió/) });
    expect(s.vista.detenidas.at(-1)).toBe(NOMBRE_VISTA);
  });

  it('si Docker no arranca, queda en error con el motivo', async () => {
    const s = montar();
    s.vista.falla = new Error('Cannot connect to the Docker daemon');
    expect(await s.proyectos.abrir('p:JohanTaborda/tienda')).toMatchObject({ estado: 'error', error: expect.stringMatching(/Docker/) });
  });

  it('cerrar detiene el contenedor y la deja apagada', async () => {
    const s = montar();
    await s.proyectos.abrir('p:JohanTaborda/tienda');
    await s.proyectos.esperar();
    expect(await s.proyectos.cerrar()).toEqual({ estado: 'apagada' });
    expect(s.vista.detenidas.at(-1)).toBe(NOMBRE_VISTA);
    expect(s.publicador.ultimo('vista.estado')?.vista).toEqual({ estado: 'apagada' });
  });

  it('antes de limpiar una corrida se detiene su vista previa; la de otro proyecto sigue', async () => {
    const s = montar();
    s.almacen.corridas.push(corridaConPr());
    s.copias.archivosPorCarpeta['C:/corridas/tienda/corrida-7-x'] = CON_MODO;
    await s.proyectos.abrir('p:JohanTaborda/tienda');
    await s.proyectos.esperar();
    await s.proyectos.alLimpiarCorrida('c-7');
    expect(s.proyectos.estado().estado).toBe('lista');
    await s.proyectos.abrir('c:c-7');
    await s.proyectos.esperar();
    await s.proyectos.alLimpiarCorrida('c-7');
    expect(s.proyectos.estado()).toEqual({ estado: 'apagada' });
  });

  it('un proyecto sin carpeta o desconocido no se abre', async () => {
    const s = montar();
    await expect(s.proyectos.abrir('p:JohanTaborda/teslo')).rejects.toThrow(/Trae el proyecto de GitHub/);
    await expect(s.proyectos.abrir('c:c-99')).rejects.toThrow(/no está en la lista/);
  });
});
