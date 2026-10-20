// Datos de ejemplo de la Etapa A: las 8 áreas. En la Etapa B vienen del servidor.
import type { Area, AreaId } from '@jt/shared';
import { areasLayout, layout, puestos, rectTam } from '@/plano';

/** Punto de paso del pasillo frente a la entrada (misma x). */
const puntoDePaso = (x: number) => layout.puntosDePaso.find((p) => Math.abs(p.pos[0] - x) < 0.01)?.id ?? '';

const info: { id: AreaId; nombre: string; color: string; coordinadorId: string | null }[] = [
  { id: 'gerencia', nombre: 'Gerencia', color: '#E0B43C', coordinadorId: null },
  { id: 'producto', nombre: 'Producto y Diseño', color: '#3D8BE0', coordinadorId: 'tiffanni' },
  { id: 'desarrollo', nombre: 'Desarrollo', color: '#3DB37A', coordinadorId: 'asley' },
  { id: 'qa', nombre: 'Calidad (QA)', color: '#E07A3D', coordinadorId: 'brayan' },
  { id: 'auditoria', nombre: 'Auditoría', color: '#8E6CD8', coordinadorId: 'martin' },
  { id: 'devsecops', nombre: 'DevSecOps', color: '#22A6A1', coordinadorId: 'luisa' },
  { id: 'revops', nombre: 'RevOps', color: '#D85A9C', coordinadorId: 'mariana' },
  { id: 'administracion', nombre: 'Administración', color: '#6B7A8F', coordinadorId: 'emanuel' },
];

export const areasMock: Area[] = info.map((a) => {
  const l = areasLayout[a.id];
  const [ancho, fondo] = rectTam(l.rect);
  return {
    ...a,
    zona: { x: l.rect[0], z: l.rect[1], ancho, fondo },
    puestos: puestos
      .filter((p) => p.areaId === a.id)
      .map((p) => ({ id: p.id, posicion: [p.pos[0], 0, p.pos[1]], rotacionY: p.rotY, ocupadoPor: null })),
    puntoEntrada: puntoDePaso(l.entrada[0]),
  };
});
