// Datos de ejemplo de la Etapa A: los 25 personajes con su apariencia de figura de bloques.
// Johan, Juan, 7 coordinadores, 10 especialistas con puesto propio y 6 empleados sin nombre.
import type { Apariencia, AreaId, Coordinador, Personaje } from '@jt/shared';

const PIEL = '#F4C430';
const COLOR: Record<AreaId, string> = {
  gerencia: '#E0B43C', producto: '#3D8BE0', desarrollo: '#3DB37A', qa: '#E07A3D',
  auditoria: '#8E6CD8', devsecops: '#22A6A1', revops: '#D85A9C', administracion: '#6B7A8F',
};
const PIERNAS = { gris: '#6B7280', azul: '#2F4B7C', negro: '#2A2A33' };

const ap = (area: AreaId, cabello: Apariencia['cabello'], colorCabello: string, piernas: string, accesorio?: Apariencia['accesorio']): Apariencia =>
  ({ piel: PIEL, torso: COLOR[area], piernas, cabello, colorCabello, accesorio });

export const SONNET = 'claude-sonnet-5-5';
export const HAIKU = 'claude-haiku-5-5';

/**
 * Coordinadores, Juan y especialistas: todos conversan con IA (chat y juntas). El perfil de
 * ejemplo resume su forma de ser; el completo, con los bloques <trabajo> y <conversacion>, está
 * en la sección "Perfiles y prompts de los personajes" y se carga en la Etapa B.
 * Arrancan libres: la fuente de ejemplo les da su trabajo según las corridas.
 */
const conIA = (
  tipo: Coordinador['tipo'], id: string, nombre: string, rol: string, areaId: AreaId, puestoId: string,
  apariencia: Apariencia, personalidad: string, prioridades: string[],
): Coordinador => ({
  id, nombre, rol, tipo, areaId, estado: 'inactivo', puestoId, apariencia, modeloIA: SONNET,
  perfil: `<conversacion>${personalidad} Prioridades: ${prioridades.join(', ')}.</conversacion>`,
});

export const coordinadoresMock: Coordinador[] = [
  conIA('asistente', 'juan', 'Juan', 'Asistente de Gerencia', 'gerencia', 'ger-juan', ap('gerencia', 'peinado', '#6B4226', PIERNAS.gris, 'lentes'),
    'Ordenado, directo y discreto. Va al grano.', ['Que Johan vea primero lo urgente', 'Convertir cada petición en un buen brief']),
  conIA('coordinador', 'tiffanni', 'Tiffanni', 'Coordinadora de Producto y Diseño', 'producto', 'pd-coord', ap('producto', 'moño', '#8A4B2A', PIERNAS.negro),
    'Pragmática y centrada en el usuario; cuida el alcance.', ['Specs claras y verificables', 'Entregar valor pronto']),
  conIA('coordinador', 'asley', 'Asley', 'Coordinadora de Desarrollo', 'desarrollo', 'dev-coord', ap('desarrollo', 'gorra', '#1F2937', PIERNAS.negro, 'audifonos'),
    'Realista con los tiempos; resiste cambios de alcance.', ['Estimaciones honestas', 'Código revisado', 'Código fácil de mantener']),
  conIA('coordinador', 'brayan', 'Brayan', 'Coordinador de Calidad', 'qa', 'qa-coord', ap('qa', 'corto', '#1D1D1D', PIERNAS.azul, 'libreta'),
    'Perfeccionista; no le gusta lanzar con errores.', ['Pruebas antes que código', 'Suite en verde antes del PR']),
  conIA('coordinador', 'martin', 'Martín', 'Coordinador de Auditoría', 'auditoria', 'aud-coord', ap('auditoria', 'peinado', '#3A2418', PIERNAS.gris, 'lentes'),
    'Metódico y desconfiado; busca problemas antes que los usuarios.', ['Hallazgos documentados con evidencia', 'Nada crítico sin atender']),
  conIA('coordinador', 'luisa', 'Luisa', 'Coordinadora de DevSecOps', 'devsecops', 'dso-coord', ap('devsecops', 'largo', '#3A2418', PIERNAS.negro, 'audifonos'),
    'Calmada; prefiere estabilidad y seguridad a novedades.', ['Despliegues seguros', 'CI en verde', 'Permisos mínimos']),
  conIA('coordinador', 'mariana', 'Mariana', 'Coordinadora de RevOps', 'revops', 'rev-coord', ap('revops', 'corto', '#C4622C', PIERNAS.azul, 'taza'),
    'Optimista, enérgica y con prisa, pero respeta los datos de su equipo.', ['Lanzar a tiempo', 'Campañas que se puedan medir', 'Clientes contentos']),
  conIA('coordinador', 'emanuel', 'Emanuel', 'Coordinador de Administración', 'administracion', 'adm-coord', ap('administracion', 'peinado', '#2B1D14', PIERNAS.negro, 'corbata'),
    'Prudente y claro con los números.', ['Costos de la fábrica bajo control', 'Contratos claros', 'Equipo cuidado']),
];

export const especialistasMock: Coordinador[] = [
  conIA('especialista', 'carolina', 'Carolina', 'Especialista en diseño', 'producto', 'pd-dis', ap('producto', 'largo', '#2EC4B6', PIERNAS.gris, 'taza'),
    'Detallista y defensora del usuario.', ['Pantallas claras', 'Consistencia visual']),
  conIA('especialista', 'camila', 'Camila', 'Especialista en desarrollo frontend', 'desarrollo', 'dev-front', ap('desarrollo', 'largo', '#7A2E1F', PIERNAS.azul, 'lentes'),
    'Cuidadosa con la experiencia y la accesibilidad.', ['Interfaces accesibles', 'Componentes reutilizables']),
  conIA('especialista', 'johnatan', 'Johnatan', 'Especialista en desarrollo backend', 'desarrollo', 'dev-back', ap('desarrollo', 'peinado', '#5A3A22', PIERNAS.negro, 'taza'),
    'Práctico y ordenado con las APIs.', ['Contratos claros', 'Lógica probada']),
  conIA('especialista', 'andres', 'Andrés', 'Especialista en bases de datos', 'desarrollo', 'dev-bd', ap('desarrollo', 'corto', '#8A5A2B', PIERNAS.gris, 'libreta'),
    'Riguroso con los datos y las migraciones.', ['Modelos de datos sólidos', 'Migraciones reversibles']),
  conIA('especialista', 'samuel', 'Samuel', 'Especialista en seguridad', 'devsecops', 'dso-seg', ap('devsecops', 'calvo', '#000000', PIERNAS.negro, 'lentes'),
    'Desconfiado por oficio; ve riesgos donde otros no.', ['Cerrar vulnerabilidades', 'Datos sensibles protegidos']),
  conIA('especialista', 'jimena', 'Jimena', 'Especialista en inteligencia de mercado', 'revops', 'rev-int', ap('revops', 'largo', '#2B1D14', PIERNAS.azul, 'lentes'),
    'Escéptica y basada en evidencia.', ['Señales reales de demanda', 'Conocer a la competencia']),
  conIA('especialista', 'juan-jose', 'Juan José', 'Especialista en soporte', 'revops', 'rev-sop', ap('revops', 'corto', '#1D1D1D', PIERNAS.gris, 'audifonos'),
    'Empático y directo; habla por los clientes.', ['Responder rápido', 'No perder clientes']),
  conIA('especialista', 'sebastian', 'Sebastián', 'Especialista en datos', 'revops', 'rev-dat', ap('revops', 'gorra', '#2F4B7C', PIERNAS.negro),
    'Analítico; solo cree en números.', ['Métricas confiables', 'Experimentos bien medidos']),
  conIA('especialista', 'luz-dary', 'Luz Dary', 'Especialista en talento humano', 'administracion', 'adm-tal', ap('administracion', 'moño', '#6B4226', PIERNAS.gris, 'libreta'),
    'Cercana y protectora del equipo.', ['Carga del equipo sana', 'Contratar bien']),
  conIA('especialista', 'maria-elena', 'María Elena', 'Especialista legal', 'administracion', 'adm-leg', ap('administracion', 'moño', '#9A9A9A', PIERNAS.negro, 'lentes'),
    'Formal y cautelosa; lee la letra pequeña.', ['Contratos claros', 'Privacidad de datos']),
];

/** Empleados sin nombre (figurantes): se identifican por su rol y se animan según el trabajo de su área. */
const empleado = (id: string, rol: string, areaId: AreaId, puestoId: string,
  cabello: Apariencia['cabello'], colorCabello: string, piernas: string): Personaje =>
  ({ id, nombre: rol, rol, tipo: 'empleado', areaId, estado: 'inactivo', puestoId,
    apariencia: ap(areaId, cabello, colorCabello, piernas) });

export const personajesMock: Personaje[] = [
  {
    id: 'johan', nombre: 'Johan', rol: 'Gerente General', tipo: 'gerente', areaId: 'gerencia',
    estado: 'trabajando', puestoId: 'ger-johan',
    apariencia: ap('gerencia', 'corto', '#2B1D14', PIERNAS.negro, 'corbata'),
  },
  ...coordinadoresMock,
  ...especialistasMock,
  empleado('product-owner', 'Product Owner', 'producto', 'pd-1', 'moño', '#1D1D1D', PIERNAS.azul),
  empleado('tester-1', 'Tester', 'qa', 'qa-1', 'largo', '#B5651D', PIERNAS.azul),
  empleado('tester-2', 'Tester', 'qa', 'qa-2', 'gorra', '#2F6FB0', PIERNAS.negro),
  empleado('analista-codigo', 'Analista de código', 'auditoria', 'aud-1', 'peinado', '#D9A441', PIERNAS.gris),
  empleado('ing-infra', 'Ingeniero de infraestructura', 'devsecops', 'dso-1', 'corto', '#5A3A22', PIERNAS.azul),
  empleado('contenido', 'Especialista de contenido', 'revops', 'rev-1', 'largo', '#E8C07A', PIERNAS.gris),
];
