// Datos de ejemplo de la Etapa A: conversaciones, respuestas, opiniones formales y frases de
// la junta para Juan, los 7 coordinadores y los 10 especialistas. Hablan del trabajo real de
// la fábrica (corridas, PRs, hallazgos y uso del plan). En la Etapa B las genera Claude con el
// Agent SDK.
import type { Conversacion, OpinionFormal } from '@jt/shared';
import { haceHoras } from '@jt/shared';
import { ISSUE_CHECKOUT } from './fabrica';

const USUARIOS_CHECKOUT = ISSUE_CHECKOUT.usuarios24h;

export const conversacionesMock = (): Conversacion[] => [
  {
    id: 'c-jimena', coordinadorId: 'jimena', resumida: false,
    mensajes: [
      { rol: 'gerente', autorId: 'johan', texto: 'Jimena, ¿vale la pena el historial de pedidos en el portal?', fecha: haceHoras(2.2) },
      { rol: 'coordinador', autorId: 'jimena', texto: 'Lo estoy validando en la corrida #12. Juan José tiene 14 tickets del último mes pidiendo ver pedidos anteriores; eso ya es una señal. Te confirmo antes de pasarlo a Tiffanni.', fecha: haceHoras(2.1) },
    ],
  },
  {
    id: 'c-asley', coordinadorId: 'asley', resumida: false,
    mensajes: [
      { rol: 'gerente', autorId: 'johan', texto: '¿Qué pasó con la corrida #10?', fecha: haceHoras(4.5) },
      { rol: 'coordinador', autorId: 'asley', texto: 'La migración de Andrés no se puede revertir sin perder el historial, y la prueba de reversión la rechaza. Necesito que decidas: o guardamos el historial en una tabla aparte, o lo dejamos fuera de esta versión.', fecha: haceHoras(4.4) },
    ],
  },
];

export const respuestasMock: Record<string, string[]> = {
  juan: [
    'Anotado. Lo convierto en un brief, elijo el carril y te dejo las preguntas en la bandeja si me falta algo importante.',
    'Hoy lo urgente es el error de Sentry en el checkout. Después, el PR #28, que ya lleva 3 días esperando.',
  ],
  tiffanni: [
    'Me gusta, pero recortaría el alcance a la mitad para que la spec quepa en una sola corrida. Riesgo: si lo hacemos completo, la spec queda con criterios que no se pueden probar.',
    'Escribo la spec con criterios Dado / Cuando / Entonces y Carolina la acompaña con el diseño. Te la paso para aprobar.',
  ],
  asley: [
    'Se puede, pero no en una sola corrida. Lo partiría en dos: primero los datos y la API, después la pantalla.',
    'Lo divido así: Andrés diseña los datos, Johnatan hace la API y Camila la pantalla. Yo reviso el código antes de pasarlo a Calidad.',
  ],
  brayan: [
    'No lo fusionaría todavía: la suite pasó, pero la revisión exploratoria encontró un caso sin cubrir con el carrito vacío.',
    'Convierto cada criterio de la spec en una prueba antes de que Desarrollo empiece. Así sabemos cuándo está terminado.',
  ],
  martin: [
    `El error de Sentry ya afecta a ${USUARIOS_CHECKOUT} usuarios y es una regresión. Lo documenté con la traza; recomiendo abrir la corrección hoy.`,
    'En la revisión de esta noche encontré una consulta vulnerable en app-reservas. No es tan urgente como el checkout, pero no debería esperar.',
  ],
  luisa: [
    'El PR #31 tiene el CI en verde y las notas de cómo revertir. Por mi lado se puede fusionar.',
    'Prefiero no abrir el PR de la corrida #12 hasta que Samuel termine la revisión de seguridad.',
  ],
  mariana: [
    '¡Me encanta! Si la campaña del portal 2.5 sale esta semana, llegamos con el lanzamiento. Riesgo: que salga antes de que se fusione el PR.\nPROPUESTA: Lanzar la campaña del portal 2.5 el mismo día en que se fusione el PR.',
    'La propuesta de la corrida #8 lleva tres textos; Sebastián define cómo medimos si funcionó.',
  ],
  emanuel: [
    'Los costos fijos de la fábrica son 138 USD al mes. El uso del plan va en 38 %: hay margen, pero no para tres corridas de Nueva función más esta semana.',
    'Si subimos el tope de Nueva función, sube el consumo del plan y te queda menos margen para programar en Claude Code.',
  ],
  carolina: [
    'Antes de construir, quiero probar el flujo con cinco clientes. Una pantalla confusa nos cuesta más en tickets de soporte.',
    'El diseño del historial de pedidos está listo: lista por fecha, filtro por estado y botón para repetir el pedido.',
  ],
  camila: [
    'La pantalla está casi lista. Me falta la navegación con teclado, que es parte de los criterios de accesibilidad.',
    'Puedo reutilizar el componente de tabla del panel de reportes; eso acorta la corrida.',
  ],
  johnatan: [
    'El endpoint del historial queda paginado. Primero escribo la prueba y después la lógica, como siempre.',
    'Necesito que Andrés confirme el índice por fecha antes de cerrar el contrato con Camila.',
  ],
  andres: [
    'La migración de la corrida #10 no se puede revertir sin perder el historial de exportaciones. Propongo una tabla aparte.',
    'Si guardamos datos personales, Samuel tiene que revisar los permisos antes del PR.',
  ],
  samuel: [
    'Ese endpoint devuelve más campos de los necesarios. Lo cerraría antes de que Luisa abra el PR.',
    'La consulta SQL de app-reservas es explotable: yo la corregiría en esta misma semana.',
  ],
  jimena: [
    'No me convence todavía. ¿Quién lo pidió? Sin una señal de demanda real es una apuesta. Riesgo: gastar una corrida en algo que nadie usa.',
    'Puedo tener el informe de precios de la competencia cuando salga de la cola: la corrida #14 está esperando turno.',
  ],
  'juan-jose': [
    'Los clientes se quejan de lo mismo desde hace un mes: no pueden ver sus pedidos anteriores. El historial resuelve 14 tickets.',
    'El error del checkout ya generó 6 tickets hoy. Yo lo pondría primero.',
  ],
  sebastian: [
    'Esta semana van 3 PRs fusionados y el tiempo de ciclo bajó a 21 horas. La tendencia es buena.',
    'Para el historial de pedidos propongo medir cuántos clientes repiten un pedido desde ahí.',
  ],
  'luz-dary': [
    'La carga está concentrada en Brayan: todas las corridas pasan dos veces por Calidad. Conviene no meter más de dos a la vez.',
    'Si sumamos un carril nuevo, tenemos que definir quién lo cubre en cada paso.',
  ],
  'maria-elena': [
    'Antes de lanzar la página para Delta hay que revisar la cláusula de datos personales: las incapacidades son datos de salud.',
    'La campaña de bienvenida no tiene problemas legales; solo hay que incluir el enlace para darse de baja.',
  ],
};

const opinion = (veredicto: OpinionFormal['veredicto'], razones: string[], riesgos: string[], recomendacion: string): OpinionFormal =>
  ({ veredicto, razones, riesgos, recomendacion });

export const opinionesMock: Record<string, OpinionFormal> = {
  juan: opinion('dudosa', ['Hay 2 PRs listos esperando tu revisión.', 'El error de Sentry crece cada hora.'], ['Que el PR #28 siga acumulando días sin revisar.'], 'Atender primero el hallazgo de Sentry y luego los PRs.'),
  tiffanni: opinion('buena', ['Resuelve una queja frecuente.', 'Es pequeño y cabe en una corrida.'], ['Retrasa la spec del Onboarding.'], 'Aprobarlo con el alcance reducido.'),
  asley: opinion('dudosa', ['Es viable con el equipo actual.', 'Reutiliza el módulo de autenticación.'], ['La migración puede fallar como en la corrida #10.'], 'Aprobarlo con el diseño de datos de Andrés primero.'),
  brayan: opinion('dudosa', ['La suite completa pasó.', 'Falta un caso con el carrito vacío.'], ['Que el error vuelva en producción.'], 'Agregar la prueba del caso y luego fusionar.'),
  martin: opinion('mala', [`El error ya afecta a ${USUARIOS_CHECKOUT} usuarios.`, 'Es una regresión de la versión 2.4.'], ['Más pedidos fallidos en el checkout.'], 'Abrir la corrección hoy.'),
  luisa: opinion('buena', ['El CI está en verde.', 'El PR trae cómo revertir.'], ['Fusionar sin la revisión de Samuel en cambios sensibles.'], 'Fusionar el PR #31.'),
  mariana: opinion('buena', ['Llega a tiempo con el lanzamiento.', 'Los textos ya están listos.'], ['Anunciar algo antes de que esté fusionado.'], 'Aprobar la campaña cuando se fusione el PR.'),
  emanuel: opinion('dudosa', ['Los costos fijos están estables.', 'El uso del plan va en 38 %.'], ['Pasar del 80 % del tope antes del viernes.'], 'No subir los topes de los carriles esta semana.'),
  carolina: opinion('buena', ['El flujo actual tiene pasos innecesarios.', 'El diseño ya está probado.'], ['Si se recorta el diseño, vuelve la confusión.'], 'Aprobarlo tal como está diseñado.'),
  camila: opinion('buena', ['El componente existe y se puede reutilizar.'], ['Falta probar la navegación con teclado.'], 'Aprobarlo y reservar tiempo para accesibilidad.'),
  johnatan: opinion('buena', ['La API es pequeña y clara.'], ['Depende del índice de Andrés.'], 'Aprobarlo después de cerrar el modelo de datos.'),
  andres: opinion('dudosa', ['El modelo es sencillo.'], ['Una migración que no se puede revertir.'], 'Usar una tabla aparte para el historial.'),
  samuel: opinion('mala', ['Devuelve campos que no hacen falta.', 'No pasó la revisión de seguridad.'], ['Exposición de datos de clientes.'], 'No abrir el PR hasta cerrar los campos.'),
  jimena: opinion('dudosa', ['Hay tickets que lo piden.', 'No hay datos de uso todavía.'], ['Invertir una corrida en algo sin demanda probada.'], 'Validar con Juan José antes de la spec.'),
  'juan-jose': opinion('buena', ['Responde a la queja más repetida.', 'Reduce tickets.'], ['Si se retrasa, siguen llegando los mismos tickets.'], 'Priorizarlo este mes.'),
  sebastian: opinion('dudosa', ['El ritmo de entregas sube.', 'Pocas semanas de historial.'], ['Decidir con pocas semanas de datos.'], 'Medir dos semanas más.'),
  'luz-dary': opinion('dudosa', ['El equipo lo puede asumir.', 'Calidad ya está muy cargada.'], ['Que Calidad se vuelva el cuello de botella.'], 'Aprobarlo sin abrir más corridas a la vez.'),
  'maria-elena': opinion('dudosa', ['Lo comercial está bien.', 'La cláusula de datos es ambigua.'], ['Manejo indebido de datos personales.'], 'Lanzar después de ajustar la cláusula de datos.'),
};

/** Una intervención de ejemplo por participante en la junta; `{tema}` se reemplaza por el tema. */
export const frasesJuntaMock: Record<string, string> = {
  tiffanni: 'Para {tema} propongo un alcance mínimo que quepa en una corrida.',
  asley: '{tema} es viable, pero lo partiría en dos corridas para no mezclar datos y pantalla.',
  brayan: 'Si vamos con {tema}, primero convierto los criterios en pruebas.',
  martin: 'Antes de {tema} revisemos los hallazgos abiertos del mismo repositorio.',
  luisa: 'Para {tema} el PR sale solo con el CI en verde y con cómo revertir.',
  mariana: '¡{tema} se vende solo! Si sale esta semana, lo anunciamos con el lanzamiento.',
  emanuel: '{tema} cabe en el uso del plan de esta semana si no abrimos otra Nueva función.',
  carolina: 'En {tema}, la experiencia tiene que ser simple; si confunde, no sirve.',
  camila: 'Para {tema} puedo reutilizar componentes que ya tenemos.',
  johnatan: 'Para {tema} necesito el contrato de la API definido desde el principio.',
  andres: 'Si {tema} toca la base de datos, la migración tiene que poder revertirse.',
  samuel: 'Antes de {tema} quiero revisar permisos y datos sensibles.',
  jimena: 'Sobre {tema}: necesito ver la señal de demanda antes de comprometernos.',
  'juan-jose': 'Los clientes llevan semanas pidiendo algo como {tema}.',
  sebastian: 'Midamos {tema}; sin números no sabremos si funcionó.',
  'luz-dary': 'Con {tema} cuidemos la carga de Calidad; todo pasa por Brayan.',
  'maria-elena': 'Para {tema} hay que revisar privacidad y contratos antes de anunciar.',
};
