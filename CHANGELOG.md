# Changelog

Cambios de cada versión de JT Factory, agrupados por tipo de commit ([Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/)). Las versiones siguen [SemVer](https://semver.org/lang/es/): cada fase de la Etapa B publica una versión menor, y la fase 12 cierra en `v1.0.0`.

## [v0.9.0] · 2026-10-23 · Fase 9: coordinadores con IA

### feat

**Coordinadores con IA**
- **server:** puerto de IA y adaptador del Claude Agent SDK, con la versión fijada y el token del plan (`CLAUDE_CODE_OAUTH_TOKEN`).
  - Cada llamada es un chat aislado: sin herramientas, un turno, sin leer la configuración del disco ni guardar la sesión, en una carpeta propia (`data/claude/`).
  - Corre en un entorno sin `ANTHROPIC_*`. Si `ANTHROPIC_API_KEY` está en el entorno, la IA se desactiva con una alerta clara.
- **data:** modelo, esfuerzo y respaldo por uso en `data/modelos.json`. El prompt base y los 18 perfiles viven en `data/prompts/`.
- **ia:** contexto real de la fábrica en cada llamada: métricas, lo del área, memorias y decisiones recientes, dentro de los presupuestos del documento. Lo que no tiene fuente dice "sin dato".
- **web:** chat con streaming.
  - El texto aparece por palabras con cursor, y «Nombre está escribiendo…» sale mientras no hay texto.
  - El chat se puede expandir.
  - Solo anima "hablando" quien escribe.
- **web:** la insignia muestra GitHub y Claude, con el vencimiento de cada token (año incluido) y "Verificar conexión", en un panel por encima de todo.
- **ia:** el token de Claude se verifica al arrancar solo si la última verificación tiene más de 12 horas, con el botón o si un chat falla. Hay alertas de token por vencer o inválido.

**Memoria**
- **ia:** al cerrar un chat, Haiku lo resume y extrae los hechos clave (JSON validado con Zod). Las decisiones de Johan quedan como memoria del coordinador del área.
- **ia:** cada llamada lleva las 8 memorias más relevantes. Lo anterior a los últimos 6 mensajes del chat viaja como resumen.

**Opinión formal**
- **ia:** JSON validado con Zod, con al menos un riesgo y un reintento.
  - Es breve: hasta 3 razones y 3 riesgos de una frase y una recomendación corta, sin marcas de chat.
  - Los supuestos van en su propio campo.
- **web:** "Pedir opinión" desde una tarjeta de la bandeja.
  - Evalúa la tarjeta misma, con su contexto: la junta (propuestas, supuestos, preguntas y resumen), el PR, la alerta o el hallazgo.
  - Admite un matiz opcional, cuya respuesta va primero.
  - La opinión se muestra en la tarjeta.

**Juntas con aclaraciones**
- **server:** cada participante responde en su turno, desde su área y con streaming. Todos los de una ronda ven las mismas métricas.
- **server:** ronda de aclaraciones entre áreas.
  - Solo pasan preguntas que citan algo concreto y tienen impacto alto, con un máximo de 2 por ronda y una por participante.
  - El preguntado responde corto.
  - La revisión usa Sonnet con esfuerzo bajo y un prompt corto. Hay un interruptor en el panel.
- **server:** menciones con «@Nombre»: solo responden los mencionados, sin aclaraciones.
- **server:** "Preguntas para Johan".
  - Hay como máximo 2 abiertas a la vez, se descartan las repetidas y cuenta una por intervención.
  - Se responden con el botón Responder o con una mención.
  - Lo que solo Johan decide (montos, costos, fechas con clientes, alcance y quiénes participan) nunca se supone y tiene prioridad.
- **server:** el historial de cada turno tiene un tope propio (`junta.historialMaxTokens`) y no usa IA.

**Historial de juntas**
- **server:** al terminar, Haiku genera el resumen en segundo plano: tema, aportes por área, acuerdos y pendientes. Se guarda con la junta y queda como memoria de los participantes.
- **web:** clic en Johan: historial de juntas.
  - Cada junta tiene su detalle: participantes, resumen, correcciones y conversación completa.
  - "Generar resumen" funciona a mano y nunca se reintenta solo.
  - Las juntas se pueden eliminar con el menú ⋯ o con clic derecho, con confirmación. Al eliminar una se borran sus memorias, y el registro de eventos no guarda el contenido.
- **web:** Actividad, En vivo y los historiales se agrupan por día.

**Propuestas y supuestos**
- **server:** una línea PROPUESTA en el chat crea una decisión del área de quien la hizo, con el enlace a la conversación. Una misma propuesta no se duplica.
- **server:** en una junta, las propuestas se juntan al terminar en una sola tarjeta, "Propuestas de la junta".
  - Haiku fusiona las del mismo objetivo con todas sus condiciones.
  - Cada propuesta tiene sus botones, y además hay "Archivar todas".
  - La tarjeta incluye las preguntas pendientes y los supuestos usados.
- **web:** los supuestos se ven resaltados. Uno que toca un tema reservado lleva el aviso «Esto lo decides tú».
- **web:** corregir un supuesto.
  - En la junta, la corrección se envía como mención.
  - En la tarjeta se escribe en línea, sin IA: el supuesto queda tachado con tu valor y la corrección pasa a la memoria.
  - "Pedir que revise" actualiza la propuesta en la misma tarjeta. Muestra el resultado junto al botón, con "Ver".

**Uso del plan y ajustes de consumo**
- **server:** cada llamada registra el consumo que reporta el SDK, por modelo.
  - "Uso del plan" suma entrada, salida y escritura de caché desde el lunes, frente a `usoPlanTopeSemanal`. Las lecturas de caché van aparte.
  - Hay aviso al 80 % y pausa de carriles al 100 %; el chat sigue funcionando.
- **web:** el detalle del contador muestra el consumo por uso y por personaje, y aclara que no es lo que queda del plan.
- **server:** sin la llamada de fondo a Haiku (título de la sesión) en cada consulta: ~45 % menos consumo.
- **server:** el prefijo fijo del prompt es idéntico entre llamadas, para leerlo de la caché.

### fix
- **server:** sin la llamada de fondo al modelo rápido en cada consulta.
- **server:** "Pedir que revise" ya no falla con propuestas largas; antes limitaba el texto a 400 caracteres.
- **web:** título del detalle de la insignia sin cortarse; correcciones visibles aunque la junta no tenga resumen; resultado de "Pedir que revise" junto al botón.
- **data:** «dilo» en el prompt base.

### test
- Vitest: 304 pruebas (128 en la v0.8.0). Todas usan un doble del puerto de IA: ni las pruebas ni el CI llaman a Claude.
  - Contexto, historial, memoria, consumo y token de Claude.
  - Chat, opinión, juntas, aclaraciones, menciones, preguntas, supuestos, propuestas y tarjeta de la junta.
  - Historial de juntas y eliminación; rutas con SSE.

### build
- `@anthropic-ai/claude-agent-sdk` con la versión fijada.
- Script `db:studio` para Drizzle Studio sobre `data/fabrica.db`.
- Migración `0002_ia`: conversaciones, memorias, juntas, consumo y ajustes.

### docs
- El documento suma modelos y esfuerzo por paso, las reglas técnicas de la junta y las desviaciones de la fase 9.
- El README describe la fase 9 y la configuración de Claude.

### chore
- Versión 0.9.0 en los `package.json` del monorepo.

## [v0.8.0] · 2026-10-22 · Fase 8: bandeja de decisiones real

### feat
- **server:** despachador de acciones (`application/despachar-decision.ts`).
  - Cada acción de una tarjeta ejecuta su caso de uso. Hoy funcionan *Archivar* y *Ya la atendí*.
  - Las de fases posteriores responden con su fase: 11 para fusionar, corridas y peticiones; 12 para hallazgos.
  - El servidor y la interfaz usan la misma tabla (`accionPendiente`, en `@jt/shared`).
  - Nunca se resuelve una decisión sola.
- **server:** orden de Juan por reglas: urgentes, después las de un hallazgo crítico, después alta, media y baja. Dentro de cada grupo, la que más lleva esperando.
- **server:** historial global en SQLite.
  - Guarda las decisiones resueltas, archivadas y cerradas, con la acción, la fecha y el resultado.
  - Se consulta en `GET /api/historial` y también va en la foto.
- **alerts:** una sola alerta de PRs estancados, con la lista de PRs y "Ver en GitHub" por PR.
- **alerts:** alertas del token de GitHub.
  - Por vencer, con menos de 30 días. La fecha sale del encabezado `github-authentication-token-expiration`.
  - Inválido (401) o sin acceso (403): alerta urgente inmediata.
- **alerts:** reglas de uso del plan (aviso al pasar del 80 %, pausa al 100 %) y token de Claude por vencer. Están probadas y reciben datos en la fase 9.
- **engine:** CI en rojo en un PR: hito IMPORTANTE en Actividad.
- **engine:** una alerta archivada o atendida no vuelve mientras su condición no traiga algo nuevo, también después de reiniciar el servidor.
- **engine:** estado "cerrada" cuando la condición de una decisión desaparece por un evento real. Pasa con una alerta resuelta en GitHub, con un token que vuelve a funcionar y con un PR fusionado o cerrado en GitHub. El historial dice por qué.
- **github:** la insignia del servidor dice si GitHub rechaza el token o le falta acceso, en lugar de fallar en silencio. El token se identifica por una huella HMAC; nunca se guarda.
- **shared:** acción `atender`, estado `cerrada`, campos `enlaces`, `alerta` y `resultado` en la decisión, y mensaje `servidor.estado`. `decision.resuelta` ahora incluye estado, resultado y fecha.
- **web:** pestañas Bandeja | Historial en la columna izquierda.
  - La alerta muestra su lista de PRs.
  - La tarjeta de un PR con el CI en rojo lleva una marca roja.
  - Los botones de fases futuras se ven deshabilitados con su fase.
- **web:** la insignia del servidor puede decir En línea, Sin conexión, GitHub sin acceso o Sin GitHub, con el motivo o el vencimiento del token al pasar el mouse.
- **web:** quietud por defecto fuera del modo Demostración.
  - No hay café, charlas ni giros de cabeza.
  - Todos empiezan sentados y sin teclear; solo los mensajes del servidor los mueven.
  - Las luces de los racks parpadean solo mientras Desarrollo tiene un paso en curso.
- **web:** pantallas de los puestos.
  - Se encienden solo cuando quien está en el puesto teclea, con una ilustración animada por área y sin texto legible.
  - El PC de Johan muestra la bandeja mientras hay decisiones esperando.
  - Hay una textura por área, que se redibuja a 4 cuadros por segundo y solo si está encendida.
  - El plano sale de la cara del monitor del Furniture Kit, sin coordenadas a mano.

### test
- Vitest: 128 pruebas (79 en la v0.7.0).
  - El orden de Juan, las reglas de alerta con reloj fijo, el motor, el despachador y el historial.
  - La migración de SQLite y el token de GitHub: vencimiento, huella, 401 y 403.
  - La consulta periódica y el reinicio del servidor sobre el mismo almacén.

### ci
- GitHub Actions en cada pull request hacia `develop` o `main`. Ninguno de los dos checks usa secretos ni el `.env`.
  - `pruebas`: instalación con `--frozen-lockfile`, chequeo de tipos, Vitest y build de la web.
  - `titulo-pr`: el título del PR debe cumplir Conventional Commits.
- Concurrencia por PR con `cancel-in-progress` y tiempo máximo por job (15 y 5 minutos). Las acciones están fijadas a un commit exacto.

### build
- Node 24 fijado con `.nvmrc` y `engines` en el `package.json` de la raíz.
- Migración `0001_historial` de SQLite.
  - Suma la columna `resuelta_en`.
  - Pasa a "cerrada" las tarjetas que la fase 7 cerró por GitHub.

### docs
- El documento detalla la fase 8, la quietud por defecto y las pantallas de los puestos.
- El documento suma la acción atender, el estado cerrada y `servidor.estado`.
- El README describe el CI y la fase 8.

### chore
- Versión 0.8.0 en los `package.json` del monorepo.

## [v0.7.0] · 2026-10-21 · Fase 7: servidor y motor de la oficina

### feat
- **server:** servidor Fastify con arquitectura hexagonal ligera.
  - `domain/` (motor, métricas, alertas y orden de Juan), `ports/` (git, almacén, publicador y reloj), `application/` (casos de uso) y adaptadores de entrada y salida.
  - Composición en `main.ts`.
- **engine:** el motor traduce los eventos de GitHub en estado.
  - Un PR abierto (sin borradores) crea la decisión "Revisar PR". Si se fusiona o se cierra, la tarjeta se cierra sola y "Entregado (semana)" sube cuando se fusiona.
  - Una tarjeta archivada vuelve si el PR recibe commits nuevos.
  - Un PR con más de 2 días sube a prioridad alta.
- **server:** SQLite con Drizzle y migraciones. Las tablas `prs`, `decisiones`, `actividad` y `eventos` van en `data/fabrica.db`.
- **github:** lectura de PRs y del CI a partir de las ejecuciones de GitHub Actions de cada commit. Un repositorio sin Actions se muestra como "sin CI".
- **server:** consulta a GitHub al arrancar y cada 5 minutos, y revisión de alertas cada minuto.
- **server:** webhook `POST /api/webhooks/github` con verificación de la firma `X-Hub-Signature-256`. Se activa en la fase 10.
- **server:** inicio de sesión solo con contraseña.
  - Se verifica con scrypt contra `ADMIN_PASSWORD_HASH`.
  - La cookie va firmada con `SESSION_SECRET`, httpOnly y sameSite strict.
  - La espera crece después de 3 intentos fallidos.
  - Todas las rutas y el WebSocket exigen la sesión, salvo el login y el webhook.
- **server:** API con `/api/estado`, `/api/metricas` y `/api/decisiones/:id`, y WebSocket en `/api/ws`.
- **shared:** foto del servidor, niveles de los contadores, fuentes pendientes, `decision.actualizada` y esquemas Zod de las peticiones HTTP.
- **web:** la oficina se lee del servidor (foto y WebSocket, con reconexión), con pantalla de inicio de sesión.
- **web:** contadores reales: Fecha y hora, PRs por revisar, Entregado (semana) y Esperan a Johan.
- **web:** contadores sin fuente en "—", con la fase en que se conectan.
  - En curso: fase 11
  - Uso del plan: fase 9
  - Errores en producción: fase 12
  - Hallazgos abiertos: fase 12
- **web:** modo Demostración con el guion de la Etapa A. Está apagado por defecto y la barra superior muestra la insignia "Demostración".
- **web:** las funciones de fases posteriores quedan deshabilitadas, con su fase a la vista.
  - Chat y opinión formal: fase 9
  - Peticiones: fase 11
  - Chat de la junta: fase 9
  - Fusionar: fase 11

### fix
- **engine:** los PRs cerrados o fusionados sin dato de Actions quedan "sin CI", no "en curso".
- **server:** el comando `crear-hash` se mueve a `apps/server/scripts/` y se ejecuta desde `apps/server` con `pnpm crear-hash`. Con `--filter` pnpm no le pasa la terminal.

### refactor
- **data:** las áreas y los personajes pasan de los datos de ejemplo a `data/areas.json` y `data/personajes.json`.

### test
- Vitest: 79 pruebas.
  - El motor, las métricas, las alertas y los casos de uso, con dobles de los puertos y un reloj fijo.
  - La firma del webhook, el hash, la sesión en todas las rutas, SQLite, el mapeo de GitHub y la consulta periódica.
- Regla de dependencias: `domain/` y `application/` solo importan `domain`, `ports`, `application` y `@jt/shared`.

### build
- `apps/server` con Fastify, `@fastify/websocket`, `@fastify/cookie`, Drizzle, better-sqlite3, Zod, Octokit, Vitest y tsx.
- `onlyBuiltDependencies` para better-sqlite3.

### docs
- Arquitectura hexagonal ligera y regla de status checks.
- Documento actualizado con lo aprendido en la fase 7.
- README con la configuración del `.env` y cómo correr el servidor y la web.
- Este CHANGELOG.

### chore
- Gitflow y Conventional Commits, con commitlint y husky en el hook `commit-msg`.
- Versión 0.7.0 en los `package.json` del monorepo.

## [v0.6.0] · 2026-10-20 · Etapa A: diseño (fases 1 a 6)

### feat
- **web:** oficina en 3D con cámara isométrica (React Three Fiber y drei), zoom y desplazamiento con límites y enfoque por área.
- **web:** terraza, 8 áreas con su color, letreros, muebles del Furniture Kit de Kenney, decoración propia de cada área y sala de juntas. Las posiciones salen de `data/layout.json`.
- **web:** 25 personajes como figuras de bloques hechas en código (`ToyFigure`), con poses, caminatas por rutas y entregas entre áreas.
- **web:** barra superior con los 8 contadores, sus reglas de color y su detalle, y la insignia del estado del servidor.
- **web:** bandeja de decisiones con tarjetas compactas que se despliegan de a una.
- **web:** "Pedirle algo a la oficina" con dos modos (crear o ajustar), carriles, sugerencia rápida de carril y adjuntos (solo nombre, tipo y tamaño). El brief de Juan es de ejemplo.
- **web:** panel del personaje y del área con las pestañas Coordinador, Equipo, Corridas, Historial y En vivo, chat de ejemplo y opinión formal.
- **web:** sala de juntas: convocar hasta 9 participantes, caminar a la sala y chat grupal de ejemplo.
- **web:** pizarras y pantallas de cada área con su información, y la Actividad con solo los hitos.
- **web:** guion de ejemplo con una corrida de Nueva función paso a paso, y figurantes que se animan según el trabajo de su área.
- **shared:** tipos del modelo de datos y de la vista.
- **data:** plano, muebles, carriles, alertas, costos y sugerencias en JSON.
