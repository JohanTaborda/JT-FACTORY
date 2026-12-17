// Pizarras, pantallas de pared, pantalla central de métricas, pared de marca y la pila
// de papeles del escritorio de Johan. El contenido sale del estado (Zustand).

import { useEffect, useMemo, useState } from 'react';
import type { Hallazgo, Tablero } from '@jt/shared';
import { ahora, hora } from '@jt/shared';
import { areaDe, DESK_OFFSET, frente, grad, lateral, muebles, pantallaCentral, puestoPorId } from '@/plano';
import { corridaAbierta, nombrePaso, pasoDe } from '@/carriles';
import { useMundo } from '@/store/mundo';
import { useUi } from '@/store/ui';
import { esClic } from './Area';
import { crearLienzo, recortar, rectRedondo, textoAjustado } from './lienzo';
import { ALTO_ESCRITORIO } from './Furniture';
import {
  columnasCalidad, columnasProducto, columnasRevops, dibujarArquitectura, dibujarCostos, dibujarKanban, dibujarProyectos, dibujarRitmo, semanasRitmo, tituloCorrida,
} from './dibujosTablero';
import { cargarProyectos } from '@/net/api';
import { DEMOSTRACION } from '@/net/modo';

const sinRaycast = () => null;
const ALTO_TABLERO = 1.2;
const BASE_TABLERO = 0.85;

const SEVERIDAD_CORTA: Record<Hallazgo['severidad'], string> = { critica: 'Crítico', alta: 'Alto', media: 'Medio', baja: 'Bajo' };
const ESTADO_HALLAZGO: Record<Hallazgo['estado'], string> = {
  nuevo: 'Nuevo', por_confirmar: 'Por confirmar', aprobado: 'Corrección', descartado: 'Descartado', corregido: 'Corregido',
};
const CI_CORTO = { verde: 'CI verde', rojo: 'CI rojo', pendiente: 'CI corriendo', sin_ci: 'Sin CI' } as const;
const NOTAS = ['#fde68a', '#bfdbfe', '#fbcfe8', '#bbf7d0', '#fed7aa'];

function Soporte({ ancho }: { ancho: number }) {
  return (
    <>
      {[-ancho / 2 + 0.12, ancho / 2 - 0.12].map((x) => (
        <group key={x} position-x={x}>
          <mesh position-y={(BASE_TABLERO + ALTO_TABLERO) / 2} castShadow raycast={sinRaycast}>
            <boxGeometry args={[0.04, BASE_TABLERO + ALTO_TABLERO, 0.04]} />
            <meshStandardMaterial color="#2b2e33" />
          </mesh>
          <mesh position-y={0.02} raycast={sinRaycast}>
            <boxGeometry args={[0.06, 0.04, 0.5]} />
            <meshStandardMaterial color="#2b2e33" />
          </mesh>
        </group>
      ))}
    </>
  );
}

/**
 * Pizarra o pantalla de un área. Cuando su área está seleccionada se resalta con el color
 * del área y, con un clic, se abre para leer lo que registra. Si el área no está
 * seleccionada, el clic selecciona el área primero.
 */
function TableroPared({ t, indice }: { t: Tablero; indice: number }) {
  const area = areaDe(t.pos);
  const activa = useUi((s) => !!area && s.areaId === area);
  const color = useMundo((s) => s.areas.find((a) => a.id === area)?.color ?? '#ffffff');
  const coordinadorId = useMundo((s) => s.areas.find((a) => a.id === area)?.coordinadorId ?? null);
  const [hover, setHover] = useState(false);
  const corridas = useMundo((s) => s.corridas);
  const peticiones = useMundo((s) => s.peticiones);
  const hallazgos = useMundo((s) => s.hallazgos);
  const actividad = useMundo((s) => s.actividad);
  const prs = useMundo((s) => s.prs);
  const ritmo = useMundo((s) => s.ritmo);
  const costos = useMundo((s) => s.costos);
  const metricas = useMundo((s) => s.metricas);
  const usoSinFuente = useMundo((s) => !!s.pendientes.uso);
  const aviso = useMundo((s) => s.alertas.usoPlanAviso);
  const proyectos = useMundo((s) => s.proyectos);
  const vista = useMundo((s) => s.vista);
  const cargado = useMundo((s) => s.cargado);
  // La pantalla de Gerencia lista los proyectos: se piden al conectar y cuando cambia un PR de corrida.
  const prsDeCorridas = corridas.filter((c) => c.prNumero && c.estado === 'esperando_aprobacion').map((c) => c.id).join(',');
  useEffect(() => {
    if (area === 'gerencia' && cargado && !DEMOSTRACION) void cargarProyectos();
  }, [area, cargado, prsDeCorridas]);
  const lienzo = useMemo(() => crearLienzo(Math.round(512 * t.ancho), Math.round(512 * ALTO_TABLERO), () => {}), [t.ancho]);

  useEffect(() => {
    const datos = { corridas, peticiones, hallazgos };
    // Corridas abiertas cuyo paso actual es de esta área.
    const enArea = corridas.filter((c) => corridaAbierta(c) && pasoDe(c, peticiones)?.areaId === area);
    const lineas = actividad.filter((a) => a.areaId === area).slice(0, 5);
    const prsVivos = prs.filter((p) => p.estado === 'abierto' || p.estado === 'cambios');
    lienzo.redibujar((ctx, w, h) => {
      // Tableros con dibujo propio de su área.
      if (area === 'gerencia') return dibujarProyectos(ctx, w, h, t.titulo, proyectos, vista);
      if (area === 'producto' && t.tipo === 'pizarra') return dibujarKanban(ctx, w, h, t.titulo, columnasProducto(datos));
      if (area === 'qa' && t.tipo === 'pizarra') return dibujarKanban(ctx, w, h, t.titulo, columnasCalidad(datos));
      if (area === 'desarrollo' && t.tipo === 'pizarra') {
        return dibujarArquitectura(ctx, w, h, t.titulo, enArea.map((c) => `${tituloCorrida(c, datos)} · ${nombrePaso(pasoDe(c, peticiones)?.id ?? '')}`));
      }
      if (area === 'revops' && t.tipo === 'pizarra') return dibujarKanban(ctx, w, h, t.titulo, columnasRevops(datos));
      if (area === 'revops' && t.tipo === 'pantalla') return dibujarRitmo(ctx, w, h, t.titulo, semanasRitmo(ritmo, prs, metricas.tiempoCicloHoras));
      if (area === 'administracion' && t.tipo === 'pizarra') return dibujarCostos(ctx, w, h, t.titulo, costos.costos, costos.moneda, usoSinFuente ? null : metricas.usoPlanSemana, aviso);
      if (t.tipo === 'pizarra') {
        ctx.fillStyle = '#fbfbf8';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#2b2e33';
        textoAjustado(ctx, t.titulo, 30, 70, w - 60, 700, 48);
        const notas = enArea.length ? enArea.map((c) => tituloCorrida(c, datos))
          : area === 'devsecops' && prsVivos.length ? prsVivos.map((p) => `PR #${p.numero} ${p.titulo}`)
            : lineas.map((l) => l.texto);
        notas.slice(0, 4).forEach((texto, i) => {
          const nw = (w - 90) / 2, nh = (h - 140) / 2;
          const x = 30 + (i % 2) * (nw + 30), y = 100 + Math.floor(i / 2) * (nh + 20);
          ctx.fillStyle = NOTAS[i % NOTAS.length];
          ctx.fillRect(x, y, nw, nh);
          ctx.fillStyle = '#3b3b3b';
          ctx.font = '600 30px Inter, sans-serif';
          const palabras = texto.split(' ');
          let linea = '', fila = 0;
          for (const p of palabras) {
            const prueba = linea ? `${linea} ${p}` : p;
            if (ctx.measureText(prueba).width > nw - 30 && linea) {
              ctx.fillText(linea, x + 15, y + 44 + fila * 36); linea = p; fila++;
              if (fila > 2) break;
            } else linea = prueba;
          }
          if (fila <= 2) ctx.fillText(linea, x + 15, y + 44 + fila * 36);
        });
      } else {
        ctx.fillStyle = '#16191f';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ffffff';
        textoAjustado(ctx, t.titulo, 30, 64, w - 60, 700, 44);
        // La pantalla de Auditoría muestra los hallazgos; se enciende en rojo si hay alguno nuevo.
        const deAuditoria = area === 'auditoria' && t.tipo === 'pantalla';
        if (deAuditoria && hallazgos.some((x) => x.estado === 'nuevo')) {
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(0, 0, w, 10);
        }
        const filas = deAuditoria
          ? hallazgos.map((x) => ({ texto: x.titulo, etiqueta: x.estado === 'nuevo' ? SEVERIDAD_CORTA[x.severidad] : ESTADO_HALLAZGO[x.estado], ok: x.estado !== 'nuevo' }))
          : area === 'desarrollo' || (area === 'devsecops' && !enArea.length)
            ? prsVivos.map((p) => ({ texto: `#${p.numero} ${p.titulo}`, etiqueta: CI_CORTO[p.ci], ok: p.ci === 'verde' }))
            : enArea.length
              ? enArea.map((c) => ({ texto: tituloCorrida(c, datos), etiqueta: nombrePaso(pasoDe(c, peticiones)?.id ?? ''), ok: c.estado !== 'esperando_aprobacion' }))
              : lineas.map((l) => ({ texto: l.texto, etiqueta: hora(l.fecha), ok: !l.etiqueta }));
        filas.slice(0, 5).forEach((f, i) => {
          const y = 120 + i * 88;
          ctx.fillStyle = '#232833';
          rectRedondo(ctx, 24, y - 50, w - 48, 72, 12);
          ctx.fill();
          ctx.font = '500 30px Inter, sans-serif';
          const anchoEt = 220;
          ctx.fillStyle = '#d6dae2';
          ctx.fillText(recortar(ctx, f.texto, w - 120 - anchoEt), 44, y - 4);
          ctx.fillStyle = f.ok ? '#1f7a4d' : '#9a3b1f';
          rectRedondo(ctx, w - 44 - anchoEt, y - 38, anchoEt, 48, 10);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = '600 26px Inter, sans-serif';
          ctx.fillText(recortar(ctx, f.etiqueta, anchoEt - 24), w - 32 - anchoEt, y - 5);
        });
      }
    });
  }, [lienzo, corridas, peticiones, actividad, hallazgos, prs, ritmo, costos, metricas, usoSinFuente, aviso, area, t, proyectos, vista]);

  return (
    <group position={[t.pos[0], 0, t.pos[1]]} rotation-y={grad(t.rotY ?? 0)}>
      <Soporte ancho={t.ancho} />
      {activa && (
        <mesh position={[0, BASE_TABLERO + ALTO_TABLERO / 2, -0.012]} raycast={sinRaycast}>
          <boxGeometry args={[t.ancho + (hover ? 0.2 : 0.12), ALTO_TABLERO + (hover ? 0.2 : 0.12), 0.03]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      )}
      <mesh
        position={[0, BASE_TABLERO + ALTO_TABLERO / 2, 0]}
        castShadow
        onClick={(e) => {
          if (!area || !esClic(e)) return;
          e.stopPropagation();
          const ui = useUi.getState();
          if (ui.areaId === area) ui.abrirTablero(indice);
          else ui.seleccionarArea(area, coordinadorId ?? (area === 'gerencia' ? 'juan' : null));
        }}
        onPointerOver={(e) => { if (!area) return; e.stopPropagation(); setHover(true); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = ''; }}
      >
        <boxGeometry args={[t.ancho, ALTO_TABLERO, 0.05]} />
        <meshStandardMaterial color={t.tipo === 'pizarra' ? '#d9dbe0' : '#111317'} />
      </mesh>
      <mesh position={[0, BASE_TABLERO + ALTO_TABLERO / 2, 0.027]} raycast={sinRaycast}>
        <planeGeometry args={[t.ancho - 0.06, ALTO_TABLERO - 0.06]} />
        <meshBasicMaterial map={lienzo.tex} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Pantalla central del pasillo: los contadores de la barra superior y la hora real. */
function PantallaCentral() {
  const m = useMundo((s) => s.metricas);
  const pendientes = useMundo((s) => s.pendientes);
  const [reloj, setReloj] = useState(ahora);
  useEffect(() => {
    const id = setInterval(() => setReloj(ahora()), 15000);
    return () => clearInterval(id);
  }, []);
  const ancho = Math.max(pantallaCentral.ancho, 2);
  const alto = 1.25;
  const lienzo = useMemo(() => crearLienzo(1024, 640, () => {}), []);

  useEffect(() => {
    const sinFuente = '#6b7280';
    const datos: [string, string, string][] = [
      ['En curso', pendientes.curso ? '—' : `${m.corridasEnCurso} · ${m.corridasEnCola} cola`, pendientes.curso ? sinFuente : '#ffffff'],
      ['PRs por revisar', String(m.prsPorRevisar), '#9cc9ff'],
      ['Entregado (semana)', String(m.entregadoSemana), '#9be7b5'],
      ['Errores en prod.', pendientes.errores ? '—' : String(m.erroresProduccion), pendientes.errores ? sinFuente : m.erroresProduccion ? '#ff8a8a' : '#9be7b5'],
      ['Hallazgos abiertos', pendientes.hallazgos ? '—' : String(m.hallazgosAbiertos), pendientes.hallazgos ? sinFuente : m.hallazgosCriticos ? '#ff8a8a' : '#ffffff'],
      ['Esperan a Johan', String(m.esperanAJohan), m.esperanAJohan ? '#ff8a8a' : '#9be7b5'],
    ];
    lienzo.redibujar((ctx, w, h) => {
      ctx.fillStyle = '#14171c';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 46px Inter, sans-serif';
      ctx.fillText('JT Factory · Métricas', 40, 72);
      ctx.fillStyle = '#9aa1ad';
      ctx.font = '500 34px Inter, sans-serif';
      const dia = `Hoy · ${hora(reloj)}`;
      ctx.fillText(dia, w - 40 - ctx.measureText(dia).width, 72);
      datos.forEach(([k, v, c], i) => {
        const col = i % 3, fila = Math.floor(i / 3);
        const x = 40 + col * 322, y = 120 + fila * 250;
        ctx.fillStyle = '#1f242c';
        rectRedondo(ctx, x, y, 300, 220, 18);
        ctx.fill();
        ctx.fillStyle = '#9aa1ad';
        ctx.font = '500 30px Inter, sans-serif';
        ctx.fillText(k, x + 24, y + 56);
        ctx.fillStyle = c;
        textoAjustado(ctx, v, x + 24, y + 150, 260, 700, 70);
      });
    });
  }, [lienzo, m, reloj]);

  const [x, z] = pantallaCentral.pos;
  return (
    <group position={[x, 0, z]}>
      <Soporte ancho={ancho} />
      <mesh position={[0, BASE_TABLERO + alto / 2, 0]} castShadow raycast={sinRaycast}>
        <boxGeometry args={[ancho + 0.06, alto + 0.06, 0.07]} />
        <meshStandardMaterial color="#0e1013" />
      </mesh>
      <mesh position={[0, BASE_TABLERO + alto / 2, 0.037]} raycast={sinRaycast}>
        <planeGeometry args={[ancho, alto]} />
        <meshBasicMaterial map={lienzo.tex} toneMapped={false} />
      </mesh>
    </group>
  );
}

function ParedMarca() {
  const { pos, ancho, rotY } = muebles.paredMarca;
  const alto = 2.7;
  const listones = useMemo(() => crearLienzo(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b07a4a';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 22) {
      ctx.fillStyle = x % 44 ? '#a46f42' : '#bb8655';
      ctx.fillRect(x, 0, 14, h);
    }
  }).tex, []);
  const cartel = useMemo(() => crearLienzo(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#1b1d22';
    rectRedondo(ctx, 0, 0, w, h, 26);
    ctx.fill();
    ctx.fillStyle = '#E0B43C';
    rectRedondo(ctx, 210, 58, 140, 140, 26);
    ctx.fill();
    ctx.fillStyle = '#1b1d22';
    ctx.font = '800 82px Inter, sans-serif';
    ctx.fillText('JT', 226, 158);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 110px Inter, sans-serif';
    ctx.fillText('Factory', 380, 166);
    void h;
  }).tex, []);
  return (
    <group position={[pos[0], 0, pos[1]]} rotation-y={grad(rotY ?? 0)}>
      <mesh position-y={alto / 2} castShadow receiveShadow raycast={sinRaycast}>
        <boxGeometry args={[ancho, alto, 0.22]} />
        <meshStandardMaterial color="#9c6b40" />
      </mesh>
      <mesh position={[0, alto / 2, 0.112]} raycast={sinRaycast}>
        <planeGeometry args={[ancho, alto]} />
        <meshStandardMaterial map={listones} roughness={0.8} />
      </mesh>
      <mesh position={[0, alto * 0.66, 0.12]} raycast={sinRaycast}>
        <planeGeometry args={[4.6, 1.15]} />
        <meshBasicMaterial map={cartel} toneMapped={false} transparent />
      </mesh>
    </group>
  );
}

/** Pila de papeles en el escritorio de Johan: crece con las decisiones pendientes. */
function PilaPapeles() {
  const pendientes = useMundo((s) => s.metricas.esperanAJohan);
  const p = puestoPorId['ger-johan'];
  const [fx, fz] = frente(p.rotY);
  const [lx, lz] = lateral(p.rotY);
  const x = p.pos[0] + fx * DESK_OFFSET + lx * 0.5;
  const z = p.pos[1] + fz * DESK_OFFSET + lz * 0.5;
  return (
    <group position={[x, ALTO_ESCRITORIO, z]} rotation-y={p.rotY}>
      {Array.from({ length: Math.min(pendientes, 12) }, (_, i) => (
        <mesh key={i} position={[(i % 3) * 0.012 - 0.012, 0.012 + i * 0.022, ((i * 7) % 3) * 0.01]} rotation-y={((i * 37) % 11) * 0.03 - 0.15} raycast={sinRaycast}>
          <boxGeometry args={[0.3, 0.02, 0.4]} />
          <meshStandardMaterial color={i % 2 ? '#ffffff' : '#f3f0e8'} />
        </mesh>
      ))}
    </group>
  );
}

export function Boards() {
  return (
    <group>
      {muebles.tableros.map((t, i) => <TableroPared key={i} t={t} indice={i} />)}
      <PantallaCentral />
      <ParedMarca />
      <PilaPapeles />
    </group>
  );
}
