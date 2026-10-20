// Vida en la oficina: cada cierto tiempo, un empleado o especialista inactivo va a la cafetería o se
// acerca a hablar con otro. Es solo visual: no cambia el estado de la fábrica. Quien está libre
// es porque su área no tiene un paso de corrida para él (los figurantes se animan así).

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { lugaresCafeteria, puestoPorId } from '@/plano';
import { useMundo } from '@/store/mundo';
import { useVisual } from '@/store/visual';

const CADA = 2.5; // segundos entre revisiones

export function VidaOficina() {
  const t = useRef(0);
  const descanso = useRef(new Map<string, number>()); // id → momento a partir del cual puede salir otra vez

  useFrame((_, dt) => {
    t.current += dt;
    if (t.current < CADA) return;
    t.current = 0;
    const ahora = performance.now();
    const { personajes } = useMundo.getState();
    const visual = useVisual.getState();

    for (const [id, e] of Object.entries(visual.excursiones)) {
      const p = personajes[id];
      if (!p || (p.estado !== 'inactivo' && !e.forzada) || e.hasta < ahora) {
        visual.terminar(id);
        descanso.current.set(id, ahora + 8000);
      }
    }

    const ocupados = new Set(Object.values(useVisual.getState().excursiones).filter((e) => e.tipo === 'cafe').map((e) => e.lugar.join(',')));
    for (const p of Object.values(personajes)) {
      if ((p.tipo !== 'empleado' && p.tipo !== 'especialista') || p.estado !== 'inactivo' || useVisual.getState().excursiones[p.id]) continue;
      if ((descanso.current.get(p.id) ?? 0) > ahora || Math.random() < 0.4) continue;
      const duracion = 14000 + Math.random() * 8000;
      const companeros = Object.values(personajes).filter(
        (o) => o.id !== p.id && o.areaId === p.areaId && o.estado === 'trabajando' && o.puestoId && puestoPorId[o.puestoId],
      );
      const libres = lugaresCafeteria.filter((l) => !ocupados.has(l.pos.join(',')));
      if ((Math.random() < 0.65 || !companeros.length) && libres.length) {
        const l = libres[Math.floor(Math.random() * libres.length)];
        ocupados.add(l.pos.join(','));
        visual.iniciar(p.id, { tipo: 'cafe', lugar: l.pos, mira: l.mira, hasta: ahora + duracion });
      } else if (companeros.length) {
        const o = companeros[Math.floor(Math.random() * companeros.length)];
        const puesto = puestoPorId[o.puestoId!];
        visual.iniciar(p.id, { tipo: 'charla', conId: o.id, lugar: puesto.acceso, mira: puesto.pos, hasta: ahora + duracion });
      }
    }
  });

  return null;
}
