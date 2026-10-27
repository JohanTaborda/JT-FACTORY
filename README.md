# JT Factory · Oficina Factory

Oficina virtual de JT Factory, una fábrica de software, vista en 3D con cámara isométrica. No es un juego ni una simulación: muestra el trabajo de la fábrica (corridas de los carriles, pull requests, errores de Sentry, hallazgos y uso del plan). Johan es el Gerente General; los coordinadores y especialistas son personajes con IA, y los empleados se mueven entre áreas según el trabajo.

La especificación completa está en [`docs/oficina-factory.md`](docs/oficina-factory.md).

## Estado

- **Etapa A (diseño):** terminada (`v0.6.0`). Escena, figuras, animaciones e interfaz.
- **Etapa B (servicio):** en curso.
  - **Fase 7:** servidor, motor de la oficina e inicio de sesión. La barra superior y la bandeja leen tus PRs reales de GitHub.
  - **Fase 8:** bandeja de decisiones real. Cada acción ejecuta su caso de uso (las de fases futuras se ven deshabilitadas con su fase), Juan ordena la bandeja por reglas y el Historial guarda lo resuelto, archivado y cerrado. Alertas de PRs estancados, CI en rojo y token de GitHub (por vencer, inválido o sin acceso). Fuera del modo Demostración la oficina está quieta: nadie camina ni teclea sin un evento real, y las pantallas de los puestos se encienden solo con trabajo.
  - **Fase 9:** coordinadores con IA (tu plan, con el Claude Agent SDK). Chat con streaming, opinión formal, memoria entre conversaciones y juntas con IA, con el estado real de la fábrica como contexto. Al terminar una junta, Haiku la resume en segundo plano; con un clic en tu figura ves el historial de juntas con su resumen y la conversación completa. El chat se puede expandir. Modelo y esfuerzo por uso en `data/modelos.json`; prompts en `data/prompts/`. El contador "Uso del plan" muestra el consumo propio de la fábrica frente a un tope semanal.
  - **Fase 10:** despliegue 24/7 en un VPS privado con Tailscale. En producción Fastify sirve también la web (un solo origen) y abre un segundo puerto local solo con `/webhooks/github`, que es lo único que Tailscale Funnel publica a internet. `GET /salud`, respaldo nocturno de la base (3:00, últimos 7, con alerta si falla dos noches seguidas) y aviso de vida a Healthchecks.io. Los scripts y la guía paso a paso están en [`scripts/servidor/`](scripts/servidor/LEEME.md).

## Requisitos

- Node.js LTS (24 o más reciente)
- pnpm (se activa con Corepack)

## Instalar

```bash
corepack enable
pnpm install
```

## Configurar el servidor (una sola vez)

1. Copia `apps/server/.env.example` como `apps/server/.env`. Si ya tienes el `.env`, solo agrega las variables que falten.
2. `GITHUB_TOKEN` es un token de permisos finos de tu cuenta personal. Debe ser de solo lectura y estar limitado a los repositorios que elijas, con los permisos *Pull requests: Read* y *Actions: Read*.
   - Define también `GITHUB_REPOS`, con los repositorios `dueño/nombre` separados por coma. Un token de permisos finos también lee los repositorios públicos, aunque no los elijas: los tuyos y aquellos donde colaboras. El token da el permiso y `GITHUB_REPOS` elige qué se sigue. Si la dejas vacía, se sigue todo lo que ve el token.
   - Un repositorio que sale de la lista o del token queda fuera de seguimiento: sus tarjetas pendientes se cierran con el motivo en el historial y sus PRs abiertos dejan de contar.
3. `SESSION_SECRET` necesita al menos 32 caracteres aleatorios. Puedes generarlo con:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```

4. `ADMIN_PASSWORD_HASH` es el hash de tu contraseña. Genéralo desde la carpeta `apps/server` con este comando, que pide la contraseña sin mostrarla en pantalla y nunca la guarda:

   ```bash
   cd apps/server
   pnpm crear-hash
   ```

   Con `pnpm --filter server crear-hash` desde la raíz no funciona: pnpm no le pasa la terminal y no puede ocultar lo que escribes.

5. `CLAUDE_CODE_OAUTH_TOKEN` es el token del plan: genéralo con `claude setup-token`. En `CLAUDE_TOKEN_FECHA` anota la fecha en que lo generaste (AAAA-MM-DD); dura un año y la fábrica avisa 30 días antes.

El `.env` nunca se sube a Git. Nunca agregues `ANTHROPIC_API_KEY`: tendría prioridad sobre el token del plan, así que si el servidor la encuentra en el entorno no usa la IA y lo avisa en la bandeja y en la insignia.

**IA de la fábrica:** cada llamada es un chat aislado (sin herramientas, un turno, sin leer tu configuración de Claude Code) y su consumo se registra. El tope semanal está en `data/alertas.json` (`usoPlanTopeSemanal`); los modelos y el esfuerzo, en `data/modelos.json`; el prompt base y el perfil de cada personaje, en `data/prompts/`. Cambiar cualquiera es editar el archivo y reiniciar el servidor. La conexión se verifica al arrancar solo si la última verificación tiene más de 12 horas; también con "Verificar conexión" en el detalle de la insignia.

## Ejecutar

Usa dos terminales:

```bash
pnpm servidor   # servidor en http://127.0.0.1:8787 (consulta GitHub al arrancar y cada 5 minutos)
pnpm dev        # web en http://localhost:5173 (reenvía /api al servidor)
```

Abre http://localhost:5173 y entra con tu contraseña.

El modo **Demostración** reproduce el guion de la Etapa A con datos de ejemplo y no necesita servidor. Se activa con el botón de la claqueta en la barra superior o desde la pantalla de inicio de sesión. Mientras está activo, la barra muestra la insignia "Demostración".

## Comandos

```bash
pnpm test          # pruebas de Vitest (servidor), incluida la regla de dependencias
pnpm typecheck     # revisa los tipos de todo el monorepo
pnpm build         # compila el frontend en apps/web/dist
pnpm --filter server db:generar   # genera una migración nueva si cambia el esquema de SQLite
```

**Drizzle Studio:** desde `apps/server`, `pnpm db:studio` abre `data/fabrica.db` en el navegador. Sirve para mirar; editar a mano puede dejar la oficina incoherente.

**CI:** en cada pull request hacia `develop` o `main`, GitHub Actions corre dos checks:

- `pruebas`: instalación, chequeo de tipos, Vitest y build de la web (`.github/workflows/ci.yml`).
- `titulo-pr`: el título del PR debe cumplir Conventional Commits (`.github/workflows/titulo-pr.yml`).

## Estructura

```
apps/web/          frontend (Vite, React, React Three Fiber, Zustand, Tailwind, shadcn/ui)
apps/server/       servidor (Fastify, SQLite con Drizzle, WebSocket), arquitectura hexagonal ligera:
  src/domain/        lógica pura: motor, métricas, alertas y decisiones
  src/ports/         interfaces de lo externo: git, almacén, publicador, reloj, IA, respaldos y aviso de vida
  src/application/   casos de uso
  src/adapters/      in: HTTP, webhooks y tareas periódicas · out: GitHub, SQLite, WebSocket, Claude, respaldos y Healthchecks
  src/main.ts        composición
packages/shared/   tipos y esquemas Zod compartidos
data/              áreas, personajes, plano, muebles, carriles, alertas, costos y sugerencias (JSON)
scripts/servidor/  preparar el VPS, desplegar, Tailscale Serve/Funnel, respaldos y servicio de systemd
docs/              documento de implementación
imagen/            imágenes de referencia del estilo visual
```

La base de datos vive en `data/fabrica.db`, que no se sube a Git. Los respaldos nocturnos del PC quedan en `data/respaldos/`.

## Servidor 24/7

La fábrica real corre en el VPS; la del PC queda para desarrollo. La guía completa (preparar el servidor, Tailscale, el `.env` del servidor, desplegar una versión, el webhook y los respaldos) está en [`scripts/servidor/LEEME.md`](scripts/servidor/LEEME.md).

Para probar en el PC el modo de producción (la web compilada servida por Fastify en el mismo origen):

1. Apaga primero el modo desarrollo (`pnpm servidor` y `pnpm dev`). Los dos modos usan los mismos puertos, 8787 y 3001.
2. Abre una ventana de PowerShell **aparte**, solo para esta prueba:

   ```powershell
   pnpm build
   cd apps/server
   $env:NODE_ENV='production'; pnpm start
   ```

3. Abre http://localhost:8787 y entra con tu contraseña.
   - En producción la cookie de sesión lleva `Secure`. Sin HTTPS, Chrome y Edge la aceptan solo en `localhost`.
   - En el servidor el HTTPS lo da Tailscale.
4. Revisa las rutas:
   - http://localhost:8787/salud responde `{"estado":"ok",…}`.
   - En el puerto de webhooks, `curl.exe -i -X POST http://127.0.0.1:3001/webhooks/github` responde **503** «El webhook está desactivado» si tu `.env` no tiene `GITHUB_WEBHOOK_SECRET` (lo normal en el PC). El 401 «Firma inválida» solo aparece cuando el secreto existe, como en el servidor.
   - `curl.exe -i http://127.0.0.1:3001/api/estado` responde 404.
5. Al terminar, detén el servidor con Ctrl+C y **cierra esa ventana**. `NODE_ENV=production` queda puesto en ella y haría que un `pnpm install` posterior omitiera las dependencias de desarrollo.

Si otro programa ocupa el puerto de webhooks (`PUERTO_WEBHOOKS`, 3001 por defecto), el comportamiento depende del modo:

- **En desarrollo:** el servidor avisa «Puerto de webhooks 3001 ocupado; el servidor sigue sin ese puerto» y sigue funcionando.
- **En producción:** se detiene con un mensaje claro, para que systemd y el aviso de caída lo noten.
