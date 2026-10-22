# Changelog

Cambios de cada versión de JT Factory, agrupados por tipo de commit ([Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/)). Las versiones siguen [SemVer](https://semver.org/lang/es/): cada fase de la Etapa B publica una versión menor, y la fase 12 cierra en `v1.0.0`.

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
