# Changelog

Cambios de cada versión de JT Factory, agrupados por tipo de commit ([Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/)). Las versiones siguen [SemVer](https://semver.org/lang/es/): cada fase de la Etapa B publica una versión menor, y la fase 13 cierra en `v1.0.0`.

## [v0.13.0] · 2026-12-18 · Fase 13 (parte a): revisión de Auditoría y diagnóstico de Calidad

Primera parte de la fase 13. Martín revisa cada semana lo que cambió en los repositorios y sus hallazgos llegan a la bandeja; aprobar uno arranca una Corrección. Cuando una corrida se traba, Calidad encuentra el error y la manda al área responsable sin preguntar a Johan. La conexión con Sentry quedó para después, por decisión de Johan: llega con la `v1.0.0`, que cierra la fase 13.

### feat

**Revisión de Auditoría y hallazgos** (#40)
- **server:** revisión semanal de Martín (Opus 5.5 medio, solo lectura): por cada repositorio en seguimiento, el diff de `develop` desde la revisión anterior (la primera vez, los últimos 7 días) y `npm audit` / `pnpm audit` en Docker sin tokens. Tope de 250.000 tokens por repositorio; configuración en `data/auditoria.json`.
- **server:** cada hora mira si pasaron 7 días desde la última revisión completa; espera si el plan está al 100 % y ocupa uno de los 2 lugares de trabajo de las corridas.
- **server:** hallazgos guardados en la base (migración `0004_auditoria`), sin repetir los abiertos o descartados. Tarjeta solo para severidad media, alta o crítica; aviso al celular solo para los críticos. «Hallazgos abiertos» deja de mostrar «—».
- **server:** **Aprobar corrección** crea una Corrección que arranca en la prueba de Brayan; al fusionar el PR, el hallazgo queda corregido, y si la corrida se cancela o el PR se cierra, vuelve a la bandeja. **Descartar** con motivo opcional.
- **web:** pantalla Hallazgos de Auditoría con **Revisar ahora** y los botones de los hallazgos de severidad baja.

**Diagnóstico de Calidad** (#40)
- **server:** cuando un paso agota sus intentos o la corrida vuelve a Desarrollo más de 2 veces, Brayan (Sonnet 5.5 medio) lee el historial, el código y lo que falló, y la manda al paso responsable con instrucciones, o corrige él mismo sus pruebas protegidas y sigue Desarrollo. Solo llegan a Johan los fallos del entorno, lo que nadie del equipo puede arreglar, la corrida con 3 diagnósticos o el tope de tokens.
- **web:** la tarjeta de una corrida detenida trae **Mandar a Calidad**.

### fix
- **server:** si Brayan encuentra en su revisión que el error está en sus propias pruebas, las corrige él en lugar de devolver la corrida a Desarrollo, que no puede tocarlas (#40).
- **server:** si Desarrollo vuelve y su código ya cumple, con la suite en verde, sigue adelante en lugar de fallar con «No cambió ningún archivo» (#40).

### docs
- `docs/oficina-factory.md`: decisiones de la fase 13 y la sección de Auditoría y Sentry al día (#40).

## [v0.12.0] · 2026-12-18 · Fase 12: versión para celular

La oficina tiene una interfaz propia para el celular, con los mismos datos y el mismo servidor. Se abre por Tailscale con el PC encendido, sin el servidor de Contabo. La interfaz del PC no cambia.

### feat

**Base y decisiones en el celular** (#30)
- **web:** la misma dirección muestra la interfaz del celular cuando el lado corto de la pantalla mide menos de 600 px. Encabezado con el estado del servidor, franja con Esperan a Johan, En curso y PRs por revisar, y 5 pestañas abajo.
- **web:** Decisiones como pantalla de inicio, con tarjetas grandes y todas sus acciones; el brief, la spec y el detalle de los contadores se abren a pantalla completa. Enlace directo a una tarjeta.
- **server:** `pnpm oficina` compila la web y la sirve desde el servidor de la fábrica (`--servir-web`), para publicarla con `tailscale serve`.

**Pedir, corridas, actividad, conversar y proyectos** (#31)
- **web:** el botón + abre «Pedirle algo» a pantalla completa, con fotos de la cámara como adjuntos. Corridas agrupadas en En marcha, En cola y Terminadas hoy; Actividad por día; Conversar con los coordinadores.
- **web:** Proyectos en el celular: Ver app arranca la vista previa y Abrir la app la abre por Tailscale en el puerto 8443.

**Cámara de vigilancia, música y avisos** (#32)
- **web:** cámara de vigilancia: la oficina 3D en vivo a pantalla completa, solo para mirar. La escena solo se descarga al abrirla.
- **web:** música tranquila: 4 piezas de piano de dominio público (Satie y Chopin), en bucle aleatorio y a volumen bajo, con un botón en el PC y en el celular.
- **server:** avisos al celular con Web Push para lo que espera a Johan (preguntas del brief, aprobar, PR, corrida detenida y alertas urgentes), con claves VAPID generadas solas. Ícono y manifest para agregar la oficina a la pantalla de inicio.
- **web:** se quita «Ver versión de PC» del celular.

**Números, memoria de las corridas y zoom de la cámara** (#33)
- **web:** pestaña Números con datos reales y gráficas en SVG: uso del plan, consumo por día, corridas de la semana, gasto por carril, consumo por uso y por personaje, entregas y bandeja.
- **server:** los personajes recuerdan su trabajo en las corridas (`<tu_trabajo>`) y consultan el detalle con la herramienta de solo lectura `consultar_corrida`, en el chat y en las juntas. Sale el texto fijo de fases del contexto.
- **data:** el tope semanal de Uso del plan pasa de 2.000.000 a 4.000.000 tokens.
- **web:** el zoom de la cámara de vigilancia es nítido: mueve la cámara 3D en lugar de agrandar la página.

**Propuestas que se deciden y vista previa más rápida** (#34)
- **server:** las propuestas del chat y de las juntas tienen Aprobar, Rechazar (con motivo opcional) y Pedir a la oficina; el autor recuerda lo que decidió Johan.
- **server:** la vista previa solo reinstala dependencias si cambió el archivo de bloqueo del proyecto: de unos 10 s a 1 s en `factory-pruebas`.

**El diseño queda junto al código** (#35)
- **server:** al aprobar la spec (o, en Ajuste, cuando Carolina participa), la fábrica guarda `diseno.md` y las pantallas en `docs/diseno/<rama>/` de la rama de la corrida, con un commit propio.
- **server:** Carolina genera en Stitch todas las pantallas que pida la spec, sin tope.

**Pendientes de fases anteriores** (#36)
- **server:** tiempo de ciclo y Pruebas en verde con las corridas de los últimos 30 días, en el detalle de Entregado (semana), en Números y en la pantalla «Ritmo de entregas».
- **ci:** script `scripts/repos/preparar-repo.sh`, que crea `develop` y protege `main` y `develop` en un repositorio nuevo, con pruebas y shellcheck en el CI.
- **web:** las acciones que aún no funcionan dicen «fase 13» o «en pausa».

### build
- **deps:** `web-push` para los avisos al celular.

### docs
- `docs/oficina-factory.md`: decisiones de cada parte de la fase 12 y el documento al día con las fases 11 y 12 (#37).

## [v0.11.0] · 2026-12-17 · Fase 11: carriles con agentes

La fábrica corre en el PC de Johan (el servidor de Contabo está apagado, con su configuración intacta). Toda petición pasa por Juan y termina en un PR que Johan fusiona.

### feat

**Peticiones y brief de Juan** (#20)
- **server:** «Pedirle algo» crea la petición y su corrida. Juan lee el repositorio y arma el brief real: carril, área, ruta, supuestos y preguntas.
- **server:** la cola de corridas tiene un máximo de 2 a la vez, un tope de tokens por corrida (Nueva función 1.200.000; Ajuste y Corrección 600.000) y se pausa al llegar al tope semanal de Uso del plan. No hay tope de corridas por semana.
- **web:** tarjeta «Preguntas del brief», con Responder, Seguir con supuestos, Revisar brief y Cancelar corrida.

**Carril Ajuste** (#21)
- **server:** cada corrida clona el repositorio en `CORRIDAS_DIR`, en `develop`, y trabaja en su propia rama.
- **server:** flujo con TDD: Tiffanni escribe la spec, Desarrollo escribe primero la prueba (que debe fallar) y luego el código, Asley revisa, Brayan corre la suite y Luisa abre el PR con `GITHUB_TOKEN_AGENTES`.
- **server:** los comandos de los agentes corren en Docker, solo con la carpeta de la corrida y sin tokens; los agentes no tienen Bash.
- **server:** vueltas a Desarrollo (máximo 2), 3 intentos por paso y escalado a Opus. La tarjeta «La corrida se detuvo» trae Reintentar y Cancelar.
- **server:** al fusionar el PR, la corrida termina, se borra su copia y la carpeta `proyecto` se actualiza con `develop`. Al cerrarlo sin fusionar, la corrida queda cancelada y su rama se borra.
- **web:** cada responsable lleva el trabajo caminando al área siguiente; **Fusionar** desde la bandeja, solo con el CI en verde.

**Carril Nueva función** (#22)
- **server:** spec de Tiffanni y diseño de Carolina con pantallas de Google Stitch (`STITCH_API_KEY`, máximo 4 pantallas). Siguen la aprobación de Johan, las pruebas de aceptación de Brayan (protegidas), el plan de Asley que elige a los especialistas, Desarrollo según el plan, la revisión, la suite, la seguridad de Samuel (Opus) y el PR.
- **web:** tarjeta «Aprobar spec» con **Pedir cambios** y una instrucción. Visor de spec, diseño y plan, con descarga en `.md`.
- **web:** la caja de pedido elige el carril con botones y muestra siempre su ruta.
- **data:** los carriles de RevOps y Administración (Investigar y Campaña) quedan en pausa, sin quitarlos.

**Carril Corrección** (#23)
- **server:** Juan arma el brief; Martín documenta el error y elige quién lo corrige; Johan aprueba; Brayan escribe la prueba que lo reproduce; Desarrollo lo corrige; el PR va en `bugfix/`.

**Pantalla de Proyectos en Gerencia** (#24)
- **server:** vista previa de cada proyecto (o de una corrida con PR abierto) en Docker, en modo de ejemplo (`vistaPrevia` en `fabrica.json`), sin tokens ni datos reales. Es una a la vez y usa `VISTA_PREVIA_PUERTO`.
- **web:** pantalla en la pared de Gerencia y ventana grande con la app; **Traer de GitHub** para los repositorios que aún no tienen carpeta.

**Pasos opcionales de Juan** (#25)
- **server:** Juan suma pasos técnicos del catálogo (diseño de Carolina, diseño de datos de Andrés, seguridad de Samuel) y la fábrica valida la ruta. Lo inválido queda como aviso, sin detener la corrida.
- **web:** casillas de pasos opcionales en el brief, para ajustar la ruta antes de enviar.

**Adjuntos de la petición** (#26)
- **server:** hasta 5 archivos (10 MB cada uno, 25 MB en total): imágenes, PDF y texto, aceptados por su contenido. Se guardan en la fábrica, Juan y los pasos los leen, y nunca entran a un commit.
- **server:** se quita el tope de corridas por semana de todos los carriles.

**Carpeta local e importación por ZIP** (#27)
- **server:** una carpeta Git del PC con `develop` se registra como repositorio (`local:<nombre>`). La corrida entrega una rama en esa carpeta, sin PR, y la fábrica revisa cada 5 minutos si se fusionó.
- **server:** el ZIP de un proyecto (hasta 100 MB) se importa a un repositorio de GitHub vacío por un PR, sin dependencias, compilados, Git, secretos ni archivos de más de 50 MB. Se rechazan rutas que salen de la carpeta y enlaces simbólicos. Al fusionar ese PR, la corrida sigue con el brief.
- **web:** «Agregar una carpeta local…» en el selector de repositorio, botón para importar el ZIP y tarjeta «Revisar la rama local».

### fix
- **web:** al volver a la pestaña después de 2 segundos o más, quien caminaba aparece en su destino y la junta queda en curso (#19).

### build
- **deps:** `fflate` (JavaScript puro, sin dependencias) para leer el ZIP del proyecto.

### docs
- `docs/oficina-factory.md`: decisiones de cada parte de la fase 11.

## [v0.10.1] · 2026-10-27 · Repositorios en seguimiento y oficina sin conexión

### fix

**Repositorios fuera de seguimiento**
- **server:** un repositorio que sale de la lista del token, o de `GITHUB_REPOS`, queda fuera de seguimiento. Es un evento real.
  - Sus tarjetas pendientes se cierran una por una con el motivo «El repositorio X ya no está en el seguimiento de la fábrica.».
  - Sus PRs abiertos dejan de contar en «PRs por revisar» y en la alerta de PRs estancados.
  - Los fusionados y cerrados quedan como historia; «Entregado (semana)» no cambia.
- **server:** un repositorio que entra o vuelve se carga como la primera sincronización: sus PRs abiertos con tarjeta nueva y sin hitos viejos.
- **server:** los errores de GitHub nunca sacan repositorios.
  - Solo cuenta una lista completa con un token que funciona. No cuentan los fallos de red, una página que falla, el 401, el 403 ni el token rechazado al leer los PRs.
  - Con 0 repositorios no se saca ninguno.
- **server:** un webhook de un repositorio que no se sigue responde 202 sin cambiar nada. El registro anota solo el nombre del repositorio.
- **server:** hitos agrupados en Actividad: una línea por consulta para los que salen y otra para los que entran, por ejemplo «N repositorios fuera de seguimiento».
  - Con uno solo, la línea lleva su nombre.
  - Los eventos son `github.repositorios_fuera`, `github.repositorios_en_seguimiento` y `github.repositorios_no_vistos`.
- **server:** si `GITHUB_REPOS` nombra repositorios que el token no ve, deja un hito agrupado. Sale una vez por situación (ajuste `github.no_vistos`): reiniciar no lo repite. La consola avisa en cada consulta.
- **server:** variable opcional `GITHUB_REPOS`, con repositorios `dueño/nombre` separados por coma.
  - Zod la valida, y el error no muestra el valor.
  - Vacía, se sigue todo lo que ve el token.
  - Al arrancar, el registro dice qué repositorios sigue la fábrica.
- **web:** en Actividad, un clic, o Enter o Espacio, despliega la lista de repositorios de esos hitos sin mover la cámara. Lleva `aria-expanded`.
- **shared:** `LineaActividad` y `notificacion` llevan `repositorios`; mensaje nuevo `prs.retirados`.

**Oficina sin conexión**
- **web:** si se cae la conexión con el servidor, la insignia cambia de inmediato y los datos se mantienen 10 s (`MARGEN_SIN_CONEXION_MS`). Pasado el margen sin reconectar:
  - el navegador borra de la memoria todo lo que vino del servidor;
  - la oficina queda sin personajes y con los paneles vacíos;
  - aparece el aviso «No hay conexión con el servidor».
- **web:** al reconectar, la oficina vuelve sola con el estado completo. Un 401 o cerrar sesión borran los datos de inmediato.
- **web:** sin datos, los contadores muestran «—», nunca 0. El reloj sigue, porque es la hora del navegador.
- **web:** sin conexión se deshabilitan los botones que llaman al servidor: chat, bandeja, junta y «Pedirle algo».
- **web:** en producción el aviso es neutro; la pista para arrancar el servidor solo aparece en desarrollo.

### test
- Vitest:
  - 402 pruebas en el servidor (351 en la v0.10.0): seguimiento de repositorios, errores de GitHub, `GITHUB_REPOS`, hitos agrupados y el borrado de PRs sin tocar el historial de tarjetas.
  - 15 en la web, que estrena Vitest: el margen sin conexión, el borrado, la reconexión, el 401 y los contadores en «—».

### docs
- README, LEEME y `.env.example`: `GITHUB_REPOS`, y que un token de permisos finos también lee los repositorios públicos. El LEEME explica cómo agregarla en el servidor.
- `CLAUDE.md` describe la carpeta local `documentacion/`.

### chore
- `.gitignore` ignora `/documentacion/`, la documentación local de Johan.
- Vitest como dependencia de desarrollo de `apps/web`.
- Versión 0.10.1 en los `package.json` del monorepo.

## [v0.10.0] · 2026-10-25 · Fase 10: despliegue 24/7

### feat

**Modo producción**
- **server:** el `.env` se lee desde `FABRICA_ENV_FILE` (en el servidor, `/opt/fabrica/config/.env`, fuera del clon) o desde `apps/server/.env`. Zod valida las variables nuevas:
  - `PUERTO_WEBHOOKS`, que debe ser distinto de `PORT`;
  - `HEALTHCHECK_URL`, solo https;
  - `DIR_RESPALDOS`;
  - `CLAUDE_CONFIG_DIR`, que solo se usa en producción.
- **server:** en producción, Fastify sirve `apps/web/dist` en el mismo origen que la API y el WebSocket.
  - Las rutas de la interfaz reciben `index.html`.
  - `assets/` se guarda en caché un año e `index.html` va con `no-cache`.
  - Escucha solo en 127.0.0.1, con `trustProxy` solo para 127.0.0.1.
  - La cookie de sesión lleva `Secure`.
- **server:** la sesión se exige en todo `/api/*`, comprobando la ruta que encontró Fastify y no solo la URL. `/api/webhooks/github` no pide sesión: lo protege la firma.
- **server:** segundo puerto local (`127.0.0.1:3001`) que solo atiende `POST /webhooks/github`.
  - Tiene un límite de 5 MB, y el registro anota solo el método y la ruta.
  - Todo lo demás responde 404. Es lo único que Tailscale Funnel publica a internet.
  - Si el puerto está ocupado, en desarrollo avisa y sigue sin él; en producción se detiene con un mensaje claro.

**Salud, respaldos y aviso de vida**
- **server:** `GET /salud` responde `{estado, version, base}`: 200, o 503 si la base no contesta. No pide sesión.
- **server:** respaldo nocturno de la base.
  - Corre a las 3:00 de Bogotá, con la API de respaldo de SQLite, como `fabrica-AAAA-MM-DD.db`. Primero se escribe como `.parcial` y se guardan los últimos 7.
  - Si falla, deja un hito en Actividad.
  - Si falla 2 noches seguidas (`respaldoNochesFallidas`), llega una alerta a la bandeja que se cierra sola con el siguiente respaldo que funcione.
- **server:** aviso de vida a Healthchecks.io al arrancar y cada 5 minutos. Si la base no contesta, llama a `/fail`. Sin `HEALTHCHECK_URL` no envía nada.

**Scripts del servidor (`scripts/servidor/`)**
- `preparar-servidor.sh` deja un Ubuntu 24.04 listo desde cero:
  - zona horaria, swap y actualizaciones automáticas;
  - el usuario `johan`, con sudo con contraseña;
  - el usuario `fabrica`, cuyo sudo solo permite detener, arrancar y reiniciar su servicio, con la regla validada con visudo;
  - ufw, Node 24 con su SHA-256, pnpm y Tailscale;
  - la llave de despliegue, con la huella de GitHub verificada por HTTPS;
  - el servicio y `fabrica-desplegar`.
  - Tiene trap ERR, y termina en «Listo: servidor preparado» o avisa «INCOMPLETO».
- `cerrar-ssh-publico.sh`:
  - antes de cambiar nada revisa Tailscale, la llave y el sudo con contraseña de johan, y que la sesión llegue por Tailscale;
  - deja SSH sin root ni contraseña, validado con `sshd -t` y comprobado con `sshd -T`;
  - cierra el 22 en ufw.
- `fabrica.service`:
  - `ProtectSystem=strict`, con escritura solo en `datos/`, `.claude/` y `/var/backups/fabrica`;
  - `NoNewPrivileges` y `Restart=always`.
- `desplegar.sh` (`fabrica-desplegar`):
  - instala una etiqueta, la última publicada o una rama de prueba;
  - respalda la base con el servicio detenido y comprueba `/salud`;
  - si falla, vuelve a la versión anterior y restaura la base.
- `serve-funnel.sh`:
  - publica la oficina solo en la tailnet y, en Funnel, solo `:8443/webhooks`;
  - comprueba siempre, dentro y fuera de la tailnet, que la oficina no quedó pública; si lo quedara, apaga Funnel;
  - comprueba que el webhook llega como `/webhooks/github`.
- `traer-respaldo.ps1` trae el último respaldo al PC por Tailscale y comprueba su SHA-256.

### fix
- **server:** las referencias a Sentry (Errores en producción, Hallazgos abiertos y sus acciones) dicen fase 13.
- **server:** el sudo de `johan` pide contraseña; ya no hay regla `NOPASSWD`.
- **server:** la comprobación de que la oficina no quedó pública corre siempre, sea cual sea la forma del prefijo de Funnel que funcione.
- **server:** `preparar-servidor.sh` ya no se corta en silencio si no puede leer la llave de GitHub. Ahora la lee por HTTPS y, si el 22 no sale, usa `ssh.github.com:443`.
- **server:** la descripción del usuario `johan` está en ASCII.
- **server:** `serve-funnel.sh` ya no duplica el código `000` cuando `curl` no conecta. Antes daba una falsa alarma de oficina pública.

### test
- Vitest: 351 pruebas (304 en la v0.9.0).
  - `/salud` y la web en producción;
  - la cookie con y sin `Secure`;
  - el webhook en los dos puertos, con y sin sesión, firma o secreto;
  - el puerto ocupado;
  - el respaldo y su alerta;
  - el horario de las 3:00 y el aviso de vida;
  - el entorno.
- 11 pruebas en bash de los scripts del servidor (`scripts/servidor/pruebas/`).

### ci
- shellcheck sobre los scripts del servidor y sus pruebas en bash.

### docs
- `scripts/servidor/LEEME.md`: la guía paso a paso del servidor, con quién ejecuta cada comando y qué se debe ver. Despliega la versión publicada.
- El README describe la fase 10 y cómo probar el modo producción en el PC.
- `.env.example` suma las variables del servidor.

### chore
- `.gitignore` ignora cualquier base SQLite (`*.db`, `*.db-*`, `*.sqlite`) y `data/respaldos/`.
- Los scripts del servidor son ejecutables.
- Versión 0.10.0 en los `package.json` del monorepo.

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
