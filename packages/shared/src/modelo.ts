// Modelo de datos de JT Factory (sección "Modelo de datos" del documento): 14 entidades,
// sin tareas ni métricas simuladas. Lo usan el servidor, la base de datos y la escena 3D.

import type { OpinionFormal } from './vista';

export type AreaId =
  | 'gerencia' | 'producto' | 'desarrollo' | 'qa' | 'auditoria'
  | 'devsecops' | 'revops' | 'administracion';

export interface Area {
  id: AreaId;
  nombre: string;
  color: string;                  // franja del letrero, torsos y etiquetas
  coordinadorId: string | null;   // Gerencia no tiene coordinador IA
  zona: { x: number; z: number; ancho: number; fondo: number };
  puestos: Puesto[];              // sillas o lugares de trabajo
  puntoEntrada: string;           // id del waypoint de la puerta
}

export interface Puesto {
  id: string;
  posicion: [number, number, number];
  rotacionY: number;
  ocupadoPor: string | null;      // id de personaje
}

export interface Apariencia {
  piel: string;                   // color de cabeza y manos
  torso: string;                  // color del área
  piernas: string;
  cabello: 'corto' | 'largo' | 'peinado' | 'moño' | 'gorra' | 'calvo';
  colorCabello: string;
  accesorio?: 'lentes' | 'audifonos' | 'taza' | 'corbata' | 'libreta';
}

export type EstadoPersonaje = 'trabajando' | 'en_transito' | 'entregando' | 'esperando' | 'bloqueado' | 'inactivo' | 'en_junta';

export interface Personaje {
  id: string;
  nombre: string;
  rol: string;
  tipo: 'gerente' | 'asistente' | 'coordinador' | 'especialista' | 'empleado';
  areaId: AreaId;
  estado: EstadoPersonaje;
  destinoAreaId?: AreaId;         // solo cuando lleva trabajo a otra área
  puestoId?: string;
  corridaId?: string;             // la corrida en la que trabaja ahora, si hay
  apariencia: Apariencia;         // figura de bloques (ver Estilo visual)
}

export interface Coordinador extends Personaje {
  perfil: string;                 // bloques <trabajo> y <conversacion>
  modeloIA: string;               // modelo del chat; sale de data/modelos.json
  esfuerzoIA: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}

export type TipoDecision =
  | 'preguntas_brief' | 'aprobar_spec' | 'revisar_pr' | 'hallazgo'
  | 'aprobar_campana' | 'reintentos_agotados' | 'propuesta' | 'alerta';

export type AccionDecision =
  | 'aprobar_paso' | 'pedir_cambios' | 'cancelar_corrida'
  | 'abrir_correccion' | 'descartar_hallazgo' | 'responder_brief'
  | 'seguir_con_supuestos' | 'crear_peticion' | 'archivar'
  | 'aprobar_propuesta' | 'rechazar_propuesta'   // la propuesta de un personaje (o de una junta)
  | 'atender'                     // "ya lo atendí": cierra una alerta que Johan resolvió por fuera
  | 'mandar_a_calidad'            // una corrida detenida: Brayan revisa dónde está el error y la manda al responsable
  | 'autorizar_excepcion';        // una corrida trabada por una regla de la fábrica: Johan autoriza la excepción

export type EstadoDecision = 'pendiente' | 'resuelta' | 'archivada' | 'cerrada';

export interface Decision {
  id: string;
  tipo: TipoDecision;
  titulo: string;
  contexto: string;               // resumen en una línea que arma Juan
  areaOrigenId: AreaId;
  corridaId?: string;
  hallazgoId?: string;
  prUrl?: string;                 // enlace directo cuando es un PR
  opciones: { id: string; texto: string; accion: AccionDecision }[];
  prioridad: 'baja' | 'media' | 'alta' | 'urgente';
  // resuelta o archivada: por Johan. cerrada: su condición desapareció por un evento
  // real (PR fusionado o cerrado, token que vuelve a funcionar). Nunca por tiempo.
  estado: EstadoDecision;
  creada: string;
  resueltaEn?: string;
  eleccion?: string;
  enlaces?: { texto: string; url: string }[];       // por ejemplo, la lista de PRs estancados
  alerta?: { clave: string; condicion: string };     // para no repetir una alerta archivada
  /** Propuesta de un personaje: su clave evita repetirla aunque la vuelva a proponer. */
  propuesta?: { clave: string; autorId: string; texto: string };
  /** Dónde nació (una propuesta): la conversación o la junta, para abrirla desde la tarjeta. */
  origen?: { tipo: 'conversacion' | 'junta'; id: string; personajeId?: string };
  /** "Propuestas de la junta": cada propuesta con sus botones y las preguntas que quedaron sin respuesta. */
  items?: ItemPropuesta[];
  preguntas?: PreguntaJohan[];
  /** "Supuestos usados" en la junta, para que Johan los corrija si no le sirven. */
  supuestos?: SupuestoJunta[];
  /** La opinión formal pedida desde la tarjeta: se muestra en la tarjeta misma. */
  opinion?: { personajeId: string; fecha: string; opinion: OpinionFormal; matiz?: string; anteriorACorreccion?: boolean };
  resultado?: string;             // qué pasó al ejecutar la acción o por qué se cerró
}

export interface Mensaje {
  rol: 'gerente' | 'coordinador';
  autorId?: string;
  texto: string;
  fecha: string;
  /** Aclaraciones entre áreas en una junta: la pregunta de un participante a otro y su respuesta. */
  aclaracion?: 'pregunta' | 'respuesta';
  /** A quién va la pregunta, o a quién responde ("Asley → Carolina"). */
  paraId?: string;
  /** Mensaje de Johan en una junta: a quiénes mencionó con "@Nombre" (solo responden ellos). */
  menciones?: string[];
  /** Mensaje de Johan en una junta: el índice del mensaje con la "Pregunta para Johan" que responde. */
  respondeA?: number;
}

/** Una propuesta de la tarjeta "Propuestas de la junta": parecidas fusionadas, con quién aportó cada matiz. */
export interface ItemPropuesta {
  id: string;
  texto: string;
  autores: string[];
  matices: { personajeId: string; matiz: string }[];
  /** aprobada, rechazada o pasada a una petición (peticion) por Johan; archivada sin decidir. */
  estado: 'pendiente' | 'archivada' | 'aprobada' | 'rechazada' | 'peticion';
  /** Rechazada: el motivo que dio Johan, si dio uno. */
  motivo?: string;
  /** Pasada a la oficina: la petición que se creó con ella. */
  peticionId?: string;
  /** Revisada por su autor con un supuesto corregido ("Pedir que revise"): el texto de antes. */
  actualizada?: boolean;
  textoAnterior?: string;
  /** La revisión concluyó que no cambia: el motivo, en una frase. */
  sinCambios?: string;
}

/** Una "Pregunta para Johan" de una junta: quién la hizo, qué pregunta y en qué mensaje. */
export interface PreguntaJohan {
  indice: number;
  autorId: string;
  texto: string;
  /** Al terminar, las parecidas van juntas: quiénes la hicieron. */
  autores?: string[];
}

/** Un supuesto con el que un participante siguió en vez de preguntar ("SUPUESTO: …"). */
export interface SupuestoJunta {
  autorId: string;
  texto: string;
  /** Johan lo corrigió en la tarjeta: su valor reemplaza al supuesto. */
  correccion?: { texto: string; fecha: string };
  /** "Pedir que revise" para esa corrección: qué pasó con cada propuesta (se borra si Johan vuelve a corregir). */
  revision?: { correccionFecha: string; fecha: string; resultados: { itemId: string; cambio: boolean; motivo?: string }[] };
}
export interface Conversacion { id: string; coordinadorId: string; mensajes: Mensaje[]; resumida: boolean }

export interface Memoria {
  id: string;
  coordinadorId: string;
  tipo: 'resumen' | 'hecho' | 'decision' | 'opinion';
  contenido: string;
  importancia: number;            // 1 a 5
  fecha: string;
  /** La junta que dejó esta memoria: al eliminar la junta, se borra con ella. */
  origenId?: string;
}

export interface Metricas {
  fecha: string;                  // hora real del servidor
  corridasEnCurso: number;
  corridasEnCola: number;
  prsPorRevisar: number;
  prMasAntiguoDias: number;       // en rojo si pasa de 2
  entregadoSemana: number;        // PRs fusionados desde el lunes
  erroresProduccion: number;      // issues de Sentry abiertos sobre el umbral
  usuariosAfectados24h: number;
  hallazgosAbiertos: number;
  hallazgosCriticos: number;
  usoPlanSemana: number;          // porcentaje del tope semanal, 0 a 100
  esperanAJohan: number;          // decisiones pendientes
  tiempoCicloHoras?: number;      // cuando haya historial: petición a PR listo, promedio de 30 días
  pruebasVerdePrimera?: number;   // cuando haya historial: % de corridas que pasan a la primera
}

export interface Junta {
  id: string;
  participantes: string[];        // coordinadores y especialistas convocados; Johan siempre está
  estado: 'convocando' | 'en_curso' | 'terminada';
  tema?: string;
  mensajes: Mensaje[];            // chat grupal; en la Etapa A, respuestas de ejemplo
  inicio: string;
  fin?: string;
  /** Al terminar, Haiku la resume en segundo plano; el resumen se guarda con la junta. */
  resumen?: ResumenJunta;
  resumenEstado?: 'generando' | 'listo' | 'no_disponible';
  /** Por qué no hay resumen (nadie habló, la IA no está disponible o no llegó en el formato). */
  resumenMotivo?: string;
  /** Supuestos que Johan corrigió desde la tarjeta, al terminar. */
  correcciones?: { autorId: string; supuesto: string; correccion: string; fecha: string }[];
}

/** Resumen de una junta (sección "Historial de juntas"): se genera una vez, al terminar. */
export interface ResumenJunta {
  tema: string;
  participantes: { id: string; nombre: string; areaId: AreaId }[];
  /** Lo que aportó cada área, en el orden de los participantes. */
  aportes: { areaId: AreaId; aporte: string }[];
  acuerdos: string[];
  pendientes: string[];
  /** Los supuestos con los que siguió la junta (salen de la conversación, no de la IA). */
  supuestos?: SupuestoJunta[];
  generado: string;
}

/** Una junta en el historial de Johan: lo que se ve en la lista, sin la conversación. */
export interface JuntaEnHistorial {
  id: string;
  tema?: string;
  inicio: string;
  fin?: string;
  duracionMin: number;
  participantes: string[];
  resumenEstado?: Junta['resumenEstado'];
}

/** Un archivo de apoyo de la petición. Con el servidor lleva el id con que se guardó en la fábrica. */
export interface ArchivoAdjunto { nombre: string; tipo: string; tamano: number; ruta?: string; id?: string }

export interface Peticion {
  id: string;
  texto: string;
  modo: 'nuevo' | 'ajuste';       // crear algo nuevo o ajustar una aplicación existente
  archivos: ArchivoAdjunto[];
  /** El ZIP del proyecto, que se importa al repositorio vacío antes del brief. */
  zip?: ArchivoAdjunto;
  repo?: string;                  // repositorio de GitHub a ajustar (dueño/nombre)
  carrilId: CarrilId;
  brief?: Brief;                  // el prompt que arma Juan para el área encargada
  areaDestinoId: AreaId;
  estado: 'recibida' | 'en_curso' | 'terminada';
  fecha: string;
  /** Johan eligió el carril con un botón: Juan lo respeta. Sin elegir, Juan decide. */
  carrilElegido?: boolean;
  /** "Revisar brief antes de enviar": el brief espera a que Johan lo revise. */
  revisar?: boolean;
}

export interface Brief {
  carrilId: CarrilId;
  areaId: AreaId;                 // área que recibe el brief
  motivo: string;                 // por qué ese carril y esa área, en una frase
  prompt: string;                 // el brief completo, con sus etiquetas XML
  ruta: { pasoId: string; origen: 'base' | 'agregado' | 'quitado'; motivo?: string }[];
  /** Lo que la fábrica corrigió de la ruta de Juan (un obligatorio quitado, un paso en pausa…). */
  avisosRuta?: string[];
  supuestos: string[];
  preguntas: string[];            // máximo 3; si hay, la corrida espera respuestas
  respuestas?: string[];
  estado: 'borrador' | 'esperando_respuestas' | 'en_revision' | 'enviado';
  version: number;                // sube cada vez que Johan responde o lo edita
}

export type CarrilId = 'nueva_funcion' | 'ajuste' | 'correccion' | 'investigar' | 'campana';

export interface PasoCarril {
  id: string;
  areaId: AreaId;
  agenteId: string;               // coordinador o especialista que ejecuta el paso
  modelo: 'haiku' | 'sonnet' | 'opus';
  herramientas: string[];         // herramientas permitidas en este paso
  requiereAprobacion: boolean;    // la corrida se detiene hasta que Johan apruebe
  obligatorio: boolean;           // false = paso opcional que Juan puede sumar o quitar
  cuando?: string;                // regla para sumarlo, si es opcional
  /** Tipo de paso opcional: los técnicos no tienen límite; los consultivos, maxOpcionales por corrida. */
  clase?: 'tecnico' | 'consultivo';
  maxTurnos?: number;             // turnos del agente en este paso (maxTurns)
  /** false = en pausa: no entra en ninguna ruta (sus áreas no participan en las corridas por ahora). */
  activo?: boolean;
}

export interface Carril {
  id: CarrilId;
  nombre: string;
  pasos: PasoCarril[];
  topeSemanal?: number;           // máximo de corridas por semana; sin él, no hay tope (decisión de Johan)
  maxOpcionales: number;          // pasos consultivos que Juan puede sumar (2)
  /** true = Juan puede sumar y quitar pasos del catálogo; sin esto, la ruta es siempre la base. */
  pasosOpcionales?: boolean;
  maxTokensCorrida?: number;      // tope de tokens de una corrida: al pasarlo, se detiene y avisa
  /** false = en pausa: no se puede pedir ni Juan lo elige. */
  activo?: boolean;
}

/** Una pantalla del diseño de Carolina generada en Stitch (la imagen se guarda en la fábrica). */
export interface PantallaDiseno {
  titulo: string;
  /** Nombre del archivo de la imagen (data/corridas/<corrida>/diseno/<archivo>). */
  archivo: string;
  /** La pantalla en Stitch (projects/<p>/screens/<s>). */
  pantalla: string;
}

export interface Corrida {
  id: string;
  carrilId: CarrilId;
  peticionId?: string;
  hallazgoId?: string;
  repo?: string;
  rama?: string;
  prUrl?: string;
  ci?: 'pendiente' | 'verde' | 'rojo';   // resultado del CI del PR
  pasoActual: number;
  intentosPaso: number;           // a la tercera falla del mismo paso, llega una decisión
  estado: 'en_cola' | 'en_curso' | 'esperando_aprobacion' | 'terminada' | 'fallida' | 'cancelada';
  tokens: number;                 // consumo acumulado de la corrida
  inicio: string;
  fin?: string;
  /** Cuándo salió de la cola por primera vez: cuenta para el tope semanal de esa semana. */
  arranque?: string;
  /** Por qué espera en la cola (dos en curso, tope semanal, plan al 100 %…), en una frase. */
  motivoEspera?: string;
  /** Carpeta de la copia del repositorio en el PC (CORRIDAS_DIR). */
  carpeta?: string;
  /** El último paso falló: qué pasó, en una frase (se reintenta o llega una decisión). */
  error?: string;
  /** Número del PR en GitHub, cuando Luisa lo abrió. */
  prNumero?: number;
  /** La spec de Tiffanni (Markdown): se guarda aquí y va en la descripción del PR. */
  spec?: string;
  /** Especialista de Desarrollo que implementa (Camila, Johnatan o Andrés), según la spec. */
  especialista?: string;
  /** Veces que la corrida volvió a Desarrollo (revisión de Asley o suite en rojo); a la tercera, decisión. */
  vueltas?: number;
  /** Lo que pidió la última revisión o la suite al volver a Desarrollo. */
  pendiente?: string;
  /** Commit con la prueba escrita antes del código, y sus archivos (Desarrollo no puede cambiarlos). */
  commitPrueba?: string;
  archivosPrueba?: string[];
  /** Tokens ya aprobados por Johan al reintentar tras pasar el tope: el tope cuenta desde aquí. */
  tokensAprobados?: number;
  /** Qué hizo cada paso: quién, qué archivos cambió, cuántos tokens usó y su commit. */
  registro?: RegistroPaso[];
  /** La copia y el volumen de Docker ya se borraron (si falló, se reintenta al arrancar). */
  limpia?: boolean;
  /** El diseño de Carolina (Markdown) y sus pantallas de Stitch. */
  diseno?: string;
  pantallas?: PantallaDiseno[];
  /** El proyecto de Stitch de la corrida (projects/<id>). */
  stitchProyecto?: string;
  /** La versión del diseño que la fábrica ya guardó en docs/diseno/ de la rama (su firma). */
  disenoEnRepo?: string;
  /** El plan técnico de Asley (Markdown) y los especialistas que eligió, en orden. */
  plan?: string;
  especialistas?: string[];
  /** El PR que escribió Luisa, guardado antes de pedirlo a GitHub: si GitHub falla, el reintento no la llama de nuevo. */
  prBorrador?: { titulo: string; cuerpo: string };
  /** El PR que importa el ZIP del proyecto: la corrida espera su fusión antes del brief. */
  importacion?: { prNumero: number; prUrl: string; rama: string };
  /** El ZIP ya se importó (su PR se fusionó). */
  importada?: boolean;
  /** Carpeta local: la rama que la corrida dejó en el repositorio de Johan y su último commit. */
  ramaLocal?: { rama: string; sha: string };
  /** Lo que pidió Johan con "Pedir cambios" en su aprobación; lo leen los pasos que se repiten. */
  cambiosPedidos?: string;
  /** La corrida se trabó: Calidad (Brayan) revisa dónde está el error antes de preguntar a Johan. */
  diagnostico?: { motivo: string };
  /** Diagnósticos de Calidad hechos en esta corrida (máximo 3 automáticos). */
  diagnosticos?: number;
  /** Excepciones a reglas de la fábrica que pidió Calidad; Johan las autoriza desde la bandeja. */
  autorizaciones?: AutorizacionCorrida[];
}

/** Una excepción a una regla de la fábrica para un paso: los archivos que ese paso puede cambiar. */
export interface AutorizacionCorrida {
  pasoId: string;
  /** Archivos o patrones ("src/setup.ts", "docs/specs/", "src/estilos/*.css"). */
  archivos: string[];
  /** Qué regla traba la corrida y por qué hace falta la excepción. */
  motivo: string;
  aprobada: boolean;
}

/** Un paso trabajado de una corrida (historial de la corrida). */
export interface RegistroPaso {
  pasoId: string;
  agenteId: string;
  inicio: string;
  fin: string;
  /** omitido: el plan de Asley no lo necesitaba (no se llamó a nadie). */
  resultado: 'ok' | 'rechazado' | 'fallo' | 'omitido';
  /** Qué hizo, en una o dos frases. */
  resumen: string;
  archivos: string[];
  tokens: number;
  /** Commit corto que dejó el paso en la rama, si dejó uno. */
  commit?: string;
  /** Modelo con el que trabajó (por si escaló a Opus). */
  modelo?: string;
  /** El aporte de un paso consultivo (voz del cliente, legal, diseño…), para los pasos siguientes. */
  aporte?: string;
}

export interface Hallazgo {
  id: string;
  origen: 'auditoria' | 'sentry';
  severidad: 'baja' | 'media' | 'alta' | 'critica';
  titulo: string;
  detalle: string;
  repo: string;
  archivo?: string;
  linea?: number;
  usuariosAfectados?: number;     // solo Sentry
  sentryIssueId?: string;
  /** Quién corrige, según Martín (Camila interfaz, Johnatan código, Andrés datos). */
  especialista?: 'camila' | 'johnatan' | 'andres';
  /** La Corrección que abrió Johan al aprobarlo. */
  corridaId?: string;
  /** Por qué se cerró (descartado con motivo, corregido o resuelto en Sentry). */
  motivoCierre?: string;
  estado: 'nuevo' | 'por_confirmar' | 'aprobado' | 'descartado' | 'corregido';
  fecha: string;
}

export interface Evento {
  id: string;
  tipo: string;                   // ej. 'corrida.paso', 'pr.fusionado', 'sentry.issue', 'decision.resuelta'
  payload: unknown;
  fecha: string;
}

// ---------------------------------------------------------------------------------------
// Pantalla de proyectos de Gerencia (fase 11, parte 4)
// ---------------------------------------------------------------------------------------

/** Un proyecto que se puede ver en la pantalla de Proyectos, con datos de ejemplo. */
export interface ProyectoLocal {
  /** "p:dueño/nombre" para la carpeta proyecto (en develop) o "c:<corrida>" para la copia de una corrida con PR abierto. */
  id: string;
  tipo: 'proyecto' | 'corrida';
  repo: string;
  /** La carpeta existe en CORRIDAS_DIR; si no, se puede traer de GitHub (solo los de tipo proyecto). */
  enCarpeta: boolean;
  /** Su fabrica.json declara "vistaPrevia": cómo arrancar con datos de ejemplo. */
  modoEjemplo: boolean;
  commit?: { sha: string; mensaje: string; fecha: string };
  corridaId?: string;
  prNumero?: number;
  prUrl?: string;
  /** El pedido de la corrida, para reconocerla en la lista. */
  titulo?: string;
}

/** La vista previa: una a la vez, en Docker, sin tokens ni variables de entorno. */
export interface EstadoVistaPrevia {
  estado: 'apagada' | 'arrancando' | 'lista' | 'error' | 'sin_modo';
  proyectoId?: string;
  /** Dónde se ve la app (por ejemplo, http://localhost:5180), cuando está lista. */
  url?: string;
  /** Las últimas líneas de lo que hace Docker mientras arranca o cuando falla. */
  salida?: string;
  error?: string;
}
