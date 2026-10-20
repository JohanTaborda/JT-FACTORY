// Íconos de área (trazos en una caja de 24×24). Se usan en los letreros 3D (Path2D)
// y en la interfaz (SVG), para que ambos se vean iguales.
import type { AreaId } from '@jt/shared';

export const ICONO_AREA: Record<AreaId, string> = {
  gerencia: 'M4 8h16v11H4z M9 8V5h6v3 M4 13h16 M11 13v2h2v-2',
  producto: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9',
  desarrollo: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M13.5 4.5l-3 15',
  qa: 'M9 3h6 M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3 M7.5 15h9',
  auditoria: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M15.5 15.5L21 21 M7.5 10.5l2 2 4-4',
  devsecops: 'M12 3l7.5 3v6c0 4.6-3.2 7.7-7.5 9-4.3-1.3-7.5-4.4-7.5-9V6z M8.5 12l2.5 2.5 4.5-5',
  revops: 'M3 20h18 M5 16l4-5 4 3 6-8 M15 6h4v4',
  administracion: 'M3 21h18 M5 21V10 M19 21V10 M9 21v-7 M15 21v-7 M3 10l9-6 9 6z',
};

export const ICONO_CAFE = 'M5 9h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z M16 11h1.5a2.5 2.5 0 0 1 0 5H16 M8 3.5v3 M11 3.5v3 M14 3.5v3';

export const ICONO_ESPERA = 'M6 3h12 M6 21h12 M7 3v3a5 5 0 0 0 10 0V3 M7 21v-3a5 5 0 0 1 10 0v3';
export const ICONO_BLOQUEO = 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M5.6 5.6l12.8 12.8';

export const ICONO_JUNTA = 'M4 10h16v3H4z M6 13v6 M18 13v6 M8 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M16 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4z';
