# Oficina Factory

Oficina virtual de JT Factory, una empresa de software, vista en 3D con cámara isométrica. No es un juego ni una simulación: muestra el trabajo real de la fábrica (corridas de los carriles, pull requests, errores de Sentry, hallazgos y uso del plan). Johan (el usuario) es el Gerente General; su figura está en Gerencia y solo sale de allí para ir a la sala de juntas. Los coordinadores y especialistas son personajes con IA con quienes Johan conversa; en la Etapa B también trabajan como agentes en carriles. Los empleados sin nombre (figurantes) se animan según el trabajo real de su área.

La oficina tiene 8 áreas, más la cafetería y la sala de juntas. Arriba: Desarrollo, Gerencia (al centro) y RevOps. Abajo: Producto y Diseño, Calidad, Auditoría (justo debajo de Gerencia), DevSecOps y Administración. La cafetería está en el extremo izquierdo del pasillo y la sala de juntas en el derecho.

## Documento de referencia

La especificación completa está en `docs/oficina-factory.md`. Léela antes de cualquier tarea y síguela: stack, arquitectura, modelo de datos, `layout.json`, motor de la oficina, bandeja de decisiones, flujo de las peticiones, sala de juntas, carriles, Auditoría, prompts de los personajes y plan por fases.

- Si algo del documento no es posible o conviene hacerlo distinto, pregúntame antes de desviarte.
- Los diagramas del documento no se exportan a Markdown. El plano de la oficina está completo en el `layout.json` de la sección "Escena 3D".

## Carpetas de apoyo

Estas carpetas ya existen en la raíz y no forman parte del código:

- `docs/`: el documento de implementación (`docs/oficina-factory.md`). Es la fuente de verdad del proyecto; si otro documento lo contradice, manda este.
- `documentacion/`: documentación de apoyo, solo local en el PC de Johan. Está en `.gitignore`: léela, pero nunca la agregues a un commit ni la fuerces con `git add -f`. En el servidor y en las corridas de agentes no existe.
  - `glosario-dominio.md`: el lenguaje ubicuo de la fábrica (petición, brief, carril, corrida, decisión, hito…). Usa esos nombres en el código, la interfaz y los mensajes.
  - `glosario-tecnico.md`: conceptos generales de software, de consulta.
  - `manual-usuario.md`: cómo se usa la oficina. Si cambias algo que el usuario ve, avísale a Johan que el manual debe actualizarse.
  - `guia-servidor-contabo.md`: los pasos y comandos del servidor (SSH, Tailscale, despliegue, uso diario). No contiene valores de contraseñas ni tokens, y nunca debe contenerlos.
- `imagen/`: imágenes de referencia del estilo visual (escena isométrica, figuras de bloques, paneles). Revísalas antes de cualquier trabajo de diseño y úsalas como guía de look and feel, sin copiar logos ni marcas que aparezcan en ellas.
- `packs/`: packs de Kenney descargados.
  - Furniture Kit: es el que se usa para los muebles. Copia a `apps/web/public/models/` solo los GLB que necesites, comprimidos con gltf-transform.
  - Mini Characters: está guardado solo como respaldo. Los personajes del proyecto son figuras de bloques hechas en código; no uses este pack salvo que yo lo pida.
  - Si un pack está en `.zip`, descomprímelo dentro de `packs/` antes de usarlo.

No modifiques ni borres el contenido de `docs/`, `documentacion/`, `imagen/` ni `packs/`.

## Entorno

- Sistema operativo: Windows.
- La raíz del proyecto es esta carpeta: `C:\Users\Johan Taborda\Desktop\Personal\Páginas Web Creadas\JT - Factory`. No crees una subcarpeta nueva para el proyecto.
- Node.js LTS y pnpm (se activa con `corepack enable`).
- Monorepo pnpm: `apps/web`, `apps/server`, `packages/shared` y `data/`.
- Repositorio de la fábrica: https://github.com/JohanTaborda/JT-FACTORY (privado, cuenta personal de Johan). Sigue la sección "Flujo de Git" del documento:
  - **Gitflow.** `main` es lo que corre en el servidor y `develop` es la integración. El trabajo va en `feature/<nombre>` o `bugfix/<nombre>`, que salen de `develop` y vuelven a `develop` por pull request (por ejemplo `feature/fase-7-servidor`). Las versiones salen por `release/<versión>` hacia `main` y `develop`, y los errores urgentes de producción por `hotfix/<versión>` desde `main`. Nombres en minúsculas, con guiones y sin tildes ni ñ.
  - **Conventional Commits** en commits y títulos de PR: `tipo(alcance): descripción`, con tipos `feat`, `fix`, `test`, `refactor`, `docs`, `style`, `perf`, `build`, `ci`, `chore` y `revert`; alcances `web`, `server`, `shared`, `data`, `docs`, `deps` o el módulo. Descripción en español, imperativo, minúscula, sin punto final, máximo 72 caracteres.
  - Nunca hagas push directo, force push ni borrado de `main` o `develop`. Abre siempre un pull request; Johan lo fusiona. Tampoco abras `release` ni `hotfix` sin que Johan lo pida.
  - Versiones: la Etapa A es `v0.6.0`; cada fase de la Etapa B publica una versión menor (`v0.7.0`…) y la fase 13 cierra en `v1.0.0`.
- Commits y pull requests sin atribución a Claude: `.claude/settings.json` tiene `attribution` vacío; no agregues líneas Co-Authored-By.
- En la Etapa B, el código vive en GitHub (cuenta personal de Johan) y la fábrica corre en un servidor siempre encendido: un VPS de Contabo con Ubuntu 24.04 (sección "Despliegue 24/7"). El PC de Johan solo hace falta para la configuración inicial.
- El servidor es privado: la oficina solo se abre por Tailscale (`tailscale serve`, HTTPS con certificado `.ts.net`, sin dominio propio) y Funnel expone a internet únicamente `/webhooks/`. Fastify escucha solo en 127.0.0.1; Funnel apunta a un segundo puerto local (127.0.0.1:3001) que solo atiende `/webhooks/` (lo demás responde 404) y la cookie de sesión lleva `Secure` en producción. SSH solo con llave, sin root y cerrado hacia internet; la app corre con el usuario `fabrica`, sin sudo.
- El servidor tiene tokens propios, distintos de los del PC, y su base de datos empieza vacía: no se copia `data/fabrica.db` del PC.
- El servidor corre siempre la última etiqueta publicada de `main` (la última release). Después de cada release, Johan la instala con `sudo -u fabrica -i fabrica-desplegar`; `--ref <rama>` solo se usa para probar una rama antes de la release. `johan` usa sudo con contraseña; los scripts nuevos se copian como `johan` (root ya no entra por SSH).
- Los scripts de `scripts/servidor/` usan `set -euo pipefail`, un trap ERR y terminan siempre en `==> Listo`, `ERROR:` o `INCOMPLETO`; nunca se cortan en silencio. Los comandos `sudo -u fabrica -i bash -c '...'` del LEEME van en una sola línea.

## Reglas de trabajo

- TypeScript en todo el proyecto.
- El proyecto va en dos etapas (sección "Plan por fases"):
  - **Etapa A, diseño (fases 1 a 6):** escena, figuras, animaciones e interfaz. Terminada y aprobada. Solo frontend, con datos de ejemplo en `apps/web/src/mock/` y los tipos de `packages/shared`. No hay servidor.
  - **Etapa B, servicio (fases 7 a 13):** servidor y motor de la oficina, bandeja de decisiones real, coordinadores con IA, despliegue 24/7, carriles con agentes, versión para celular (fase 12) y Auditoría con Sentry (fase 13).
  - Hasta la fase 11, la interfaz se diseña y se revisa para computador. La versión para celular es una interfaz propia (no la del computador encogida), con los mismos datos y el mismo servidor; no se adelanta trabajo de celular en fases anteriores.
  - La Etapa B empieza en la fase 7. Las fases 7 a 10 están terminadas (`v0.7.0` a `v0.10.0`, más el parche `v0.10.1`). Trabaja solo en la fase que yo te pida y no adelantes trabajo de las siguientes.
  - Mientras una fuente real no esté conectada, su contador muestra "—" con la fase en que se conecta; nunca un valor inventado. El guion de la Etapa A solo se reproduce en el modo Demostración, apagado por defecto y marcado en la barra superior.
- Trabaja fase por fase y en orden. Antes de pasar a la siguiente, verifica tú mismo que la actual cumple su criterio de terminado. En la Etapa B, al terminar una fase, abre su pull request hacia `develop` y espera mi aprobación antes de seguir con la siguiente.
- TDD en la Etapa B: la lógica del servidor (motor de la oficina, reglas de alerta, métricas, cola de carriles y umbral de Sentry) se escribe con la prueba primero, usando Vitest: prueba que falla, código mínimo para que pase y luego limpieza. La escena 3D y la interfaz se revisan visualmente.
- El servidor sigue una arquitectura hexagonal ligera (sección "Arquitectura del servidor"): `domain/` y `application/` con la lógica pura, `ports/` con las interfaces y `adapters/in` y `adapters/out` con Fastify, webhooks, GitHub, SQLite, WebSocket, Sentry y el Agent SDK. `domain/` y `application/` nunca importan nada de `adapters/`. Puertos solo donde hay algo externo; sin capas de más.
- Los componentes leen los datos desde el estado (Zustand), nunca directamente de los archivos de ejemplo, para que en la Etapa B solo cambie la fuente de datos.
- Antes de instalar dependencias o crear muchos archivos, muéstrame el plan en una lista corta y espera mi confirmación.
- Al terminar cada paso, dime qué cambió, cómo ejecutarlo y qué debo ver en pantalla.
- Sin simulación: no hay presupuesto, reputación, moral, usuarios inventados, indicador de deuda técnica, reloj simulado, velocidad, pausa, efectos ni eventos o noticias inventados. Todo lo que muestra la oficina sale de datos reales (sección "Motor de la oficina"); en la Etapa A, de datos de ejemplo que imitan datos reales. Las decisiones nunca se resuelven solas ni vencen por tiempo: las resuelve o archiva Johan, y solo quedan cerradas sin él cuando su condición desaparece por un evento real (un PR fusionado o cerrado, un token que vuelve a funcionar), con el motivo en el historial.
- Barra superior: los 8 contadores de la sección "Interfaz de usuario" (Fecha y hora real, En curso, PRs por revisar, Entregado (semana), Errores en producción, Hallazgos abiertos, Uso del plan y Esperan a Johan), cada uno con su regla para ponerse en rojo y su detalle al hacer clic. En lugar de la insignia "Simulación" se muestra el estado del servidor (En línea o Sin conexión).
- Archivos adjuntos y repositorios en "Pedirle algo": en la Etapa A solo se leen nombre, tipo y tamaño para mostrarlos, y la lista de repositorios es de ejemplo. Nunca subas, copies ni modifiques archivos del usuario.

## Conexión con Claude (Etapa B)

- No se usa la API de Claude ni Claude Platform, y no se compran créditos. Toda la IA usa el plan de Johan a través del Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`), autenticado con el token que genera `claude setup-token`.
- El token va en la variable `CLAUDE_CODE_OAUTH_TOKEN`. Nunca agregues `ANTHROPIC_API_KEY`: tiene prioridad sobre el token.
- Los tokens (`CLAUDE_CODE_OAUTH_TOKEN`, `GITHUB_TOKEN`, `GITHUB_WEBHOOK_SECRET`, `SENTRY_AUTH_TOKEN`, `SENTRY_WEBHOOK_SECRET`) y los del inicio de sesión (`SESSION_SECRET`, `ADMIN_PASSWORD_HASH`) van solo en `apps/server/.env`, igual que `HEALTHCHECK_URL` (solo en el servidor). `GITHUB_REPOS` (opcional, no secreta) también va en el `.env` de cada entorno: elige qué repositorios sigue la fábrica entre los que ve el token, porque un token de permisos finos también lee los repositorios públicos. Nunca en el frontend ni en Git. En Git solo va `apps/server/.env.example`, con los nombres y sin valores.
- En la fase 7, `GITHUB_TOKEN` es un token de permisos finos de Johan, de solo lectura y limitado a los repositorios que él elija. Los permisos de escritura llegan en la fase 11, con la cuenta de los agentes.
- Modelos y esfuerzo (sección "Modelos y consumo"): se eligen por paso, no por área, con la opción `effort` del Agent SDK. Conversaciones, juntas y opinión formal: Sonnet 5.5, esfuerzo medio. Memoria y textos de la bandeja: Haiku 5.5, bajo. Brief de Juan: Sonnet 5.5, alto. Desarrollo: Sonnet 5.5 alto, y escala a Opus 5.5 medio solo si un paso falla 2 veces o Johan aprueba una corrida compleja. Seguridad de Samuel: Opus 5.5 alto. Revisión semanal de Martín: Opus 5.5 medio. El resto según la tabla. Identificadores exactos (`claude-sonnet-5-5`, `claude-opus-5-5`, `claude-haiku-5-5`), nunca alias; configuración en `data/modelos.json` y `data/carriles.json`, no en el código; con cadena de respaldo (`fallbackModel`).
- "Uso del plan" es el consumo propio de la fábrica (tokens que reporta cada llamada) frente a un tope semanal en `data/alertas.json`; Claude no informa cuánto queda del plan, así que nunca se muestra como si lo supiera.
- Nada debe quedar atado a una cuenta: cambiar de cuenta de Claude, GitHub o Sentry tiene que ser solo reemplazar su token en el `.env` y reiniciar. Los datos y memorias viven en la base de datos de la fábrica.
- Toda petición pasa primero por Juan, que la convierte en un brief (sección "El brief de Juan"): el prompt con etiquetas XML con el que trabaja el área encargada. El brief se guarda con la petición y es la entrada del primer paso del carril. Juan también define la ruta: parte de la ruta base del carril y suma los pasos técnicos del catálogo cuya condición se cumple (diseño de datos, seguridad, diseño), hasta 2 consultivos (legal, métrica de éxito, voz del cliente) y solo quita lo que el catálogo permite; los pasos obligatorios nunca se quitan ni se reordenan (sección "Pasos obligatorios y opcionales"). En la fase 6 se muestra el brief de ejemplo de Delta del documento.
- Los agentes nunca hacen push a la rama principal: cada corrida trabaja en un clon aislado, en su propia rama, y termina en un pull request que Johan aprueba.
- Auditoría encuentra y documenta problemas, pero no corrige código. Las correcciones van por el carril Corrección.
- El motor de la oficina escucha los carriles, los webhooks de GitHub y Sentry (validados con su firma) y el uso del Agent SDK, y los traduce en estado de la escena, métricas y alertas (`data/alertas.json`). Los costos fijos van en `data/costos.json`.

## Reglas de diseño

- La lógica manda, la animación obedece: el estado vive en el servidor y la escena 3D solo lo dibuja.
- Posiciones en metros, siempre leídas de `data/layout.json`. No escribas coordenadas a mano en los componentes.
- Las posiciones que cambian en cada frame se actualizan con referencias dentro de `useFrame`, no con estado de React.
- Interfaz con Tailwind CSS; shadcn/ui para paneles y componentes (HUD, chat, tarjetas, menú de la junta).
- Estilo visual: sigue la sección "Estilo visual" del documento. Los personajes son figuras de bloques tipo juguete construidas en código (componente `ToyFigure`), sin archivos de modelo; sus poses se animan rotando piezas. No copies logos ni diseños de marcas registradas.
- Letreros de área, terraza, baranda, árboles y sala de juntas también se construyen en código. Solo los muebles vienen del Furniture Kit de Kenney (GLB en `apps/web/public/models/`).
- Cada área tiene su color (tabla "Colores por área"); úsalo en torsos, letreros, tarjetas y actividad.
- Etiquetas de nombre: no se muestran todo el tiempo. Al hacer clic en un área aparece la etiqueta de su coordinador, solo si está en el área (no si está en una junta o caminando fuera). Los especialistas y empleados muestran su nombre al pasar el mouse.
- Paneles de cada área (pizarras y pantallas): con el área seleccionada, un clic en uno de ellos muestra su información. Este comportamiento ya está implementado; no lo cambies salvo que yo lo pida.
- La interfaz sigue el esquema de la sección "Interfaz de usuario": tarjetas de decisión y hallazgos a la izquierda; panel de pedido, personaje seleccionado (o junta en curso) y actividad a la derecha.
- Cada personaje pertenece a su área y solo trabaja en sus propios puestos: nadie ocupa puestos de otra área ni espera a que se libere uno. Cuando una corrida cambia de área, el responsable la lleva al punto de `entrega` del área destino, la deja en la bandeja y vuelve a su puesto; la gente del área destino la trabaja (sección "Rutas entre áreas").
- Quietud por defecto (sección "Quietud por defecto"): nadie camina ni teclea sin un evento real. Solo hay dos motivos para moverse: llevar el trabajo terminado de una corrida al punto de `entrega` del área siguiente y volver, o ir a la sala de juntas cuando Johan la convoca. Solo teclea quien tiene un paso en curso (o un figurante cuya área lo tiene). Sin trabajo, todos están sentados en su puesto, quietos. Hablar también es un evento real: mientras Johan conversa con un personaje (o en una junta), ese personaje muestra la animación de hablar sin levantarse. No hay caminatas al azar, café ni charlas fuera del modo Demostración.
- Pantallas de los puestos (sección "Pantallas de los puestos"): el monitor de un puesto se enciende solo cuando quien está en él teclea, con una ilustración animada propia de su área (por ejemplo, líneas de código en Desarrollo y pruebas en verde o rojo en Calidad). Sin trabajo, apagado. Con el servidor, todas las de quienes tienen un paso en curso; en el modo Demostración, algunas según el guion.
- Cada área tiene decoración propia de su trabajo (sección "Decoración por área"), por ejemplo racks de servidores y cables en Desarrollo. Sus posiciones van en `layout.json`, en `decoracion`.
- Sala de juntas: sigue la sección "Sala de juntas". Al convocar, Johan y los participantes elegidos (coordinadores y especialistas, máximo 9) caminan a la sala, sus puestos quedan vacíos (estado `en_junta`) y al terminar vuelven. Al terminar no hay discurso de cierre: el resumen se genera en segundo plano (Haiku 5.5, bajo) y se consulta en el historial de juntas, con un clic en la figura de Johan. Las juntas se pueden eliminar desde el historial (menú ⋯ o clic derecho, con confirmación). Tras cada respuesta de todos, hay una ronda corta de aclaraciones entre áreas: máximo 2 preguntas, solo críticas para el proyecto y citando algo concreto, sin repreguntas (sección "Aclaraciones entre áreas").

## Personajes

| Área | Nombre | Rol |
| --- | --- | --- |
| Gerencia | Johan | Gerente General (el usuario) |
| Gerencia | Juan | Asistente de Gerencia |
| Producto y Diseño | Tiffanni | Coordinadora de Producto y Diseño |
| Producto y Diseño | Carolina | Especialista en diseño |
| Desarrollo | Asley | Coordinadora de Desarrollo |
| Desarrollo | Camila | Especialista en desarrollo frontend |
| Desarrollo | Johnatan | Especialista en desarrollo backend |
| Desarrollo | Andrés | Especialista en bases de datos |
| Calidad (QA) | Brayan | Coordinador de Calidad |
| Auditoría | Martín | Coordinador de Auditoría |
| DevSecOps | Luisa | Coordinadora de DevSecOps |
| DevSecOps | Samuel | Especialista en seguridad |
| RevOps | Mariana | Coordinadora de RevOps |
| RevOps | Jimena | Especialista en inteligencia de mercado |
| RevOps | Juan José | Especialista en soporte |
| RevOps | Sebastián | Especialista en datos |
| Administración | Emanuel | Coordinador de Administración |
| Administración | Luz Dary | Especialista en talento humano |
| Administración | María Elena | Especialista legal |

Además hay 6 empleados sin nombre: 1 Product Owner (Producto y Diseño), 2 testers (Calidad), 1 analista de código (Auditoría), 1 ingeniero de infraestructura (DevSecOps) y 1 especialista de contenido (RevOps). Desarrollo ya no tiene empleados sin nombre: Camila, Johnatan y Andrés son especialistas con puesto propio. En total son 25 personajes.

Cada personaje tiene un perfil con dos bloques (sección "Perfiles y prompts de los personajes"): `<trabajo>`, que se usa siempre, y `<conversacion>`, solo en el chat y las juntas. Hay dos prompts base: el de conversación (respuestas de uno o dos párrafos) y el de trabajo (para los carriles, sin límite de extensión). Los perfiles no tienen sesgos: cada uno tiene un "punto de control" que previene el error típico de su rol.

Las áreas de la versión de 14 oficinas ya no existen: Inteligencia, Diseño, DevOps, Ciberseguridad, Marketing, Datos, Soporte, Finanzas, Talento Humano y Legal quedaron dentro de las 8 áreas nuevas. Quita a Valeria, Kevin, Olivia y Nicolás, y actualiza a cualquier personaje que esté con otro nombre, rol o área según esta tabla.
