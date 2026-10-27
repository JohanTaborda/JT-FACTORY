# Servidor 24/7: guía paso a paso

Esta guía deja la fábrica corriendo en el VPS de Contabo (Ubuntu 24.04), privada detrás de Tailscale. Sigue la sección "Despliegue 24/7" de `docs/oficina-factory.md`.

Cada paso dice **dónde** se ejecuta y **qué debes ver**:

- **PC**: PowerShell en tu computador, en la carpeta del proyecto.
- **Servidor (root)**: conectado por SSH como root. Solo en los pasos 1 y 2.
- **Servidor (johan)**: conectado por SSH como johan. Usa `sudo` cuando el comando lo indica.

Reglas de seguridad:

- Los tokens y contraseñas los escribes tú, directamente en el servidor.
- Nunca pegues un token en un chat, en GitHub ni en un archivo del repositorio.
- Si pegas uno por error en otro lugar, revócalo y genera otro.

## Archivos de esta carpeta

| Archivo | Qué hace |
| --- | --- |
| `preparar-servidor.sh` | Deja el Ubuntu listo desde cero. Configura la zona horaria y la swap, crea los usuarios `johan` y `fabrica`, activa las actualizaciones automáticas, configura el firewall e instala Node 24, pnpm, Tailscale, la llave de despliegue y el servicio. Se puede repetir. |
| `cerrar-ssh-publico.sh` | Cierra SSH hacia internet cuando ya funciona por Tailscale: sin root, sin contraseña y sin el puerto 22 abierto. |
| `fabrica.service` | Servicio de systemd. Arranca con el servidor, se reinicia si falla y corre endurecido. |
| `desplegar.sh` | Instala una versión. Queda instalado en el servidor como `fabrica-desplegar`. Si la versión nueva falla, vuelve a la anterior con la base de datos como estaba. |
| `serve-funnel.sh` | Publica la oficina solo en tu tailnet. A internet solo publica `/webhooks/`. Al final comprueba que quedó así. |
| `traer-respaldo.ps1` | Trae a tu PC el último respaldo nocturno, por Tailscale. |

## Cómo queda el servidor

| Qué | Dónde |
| --- | --- |
| Código (el clon) | `/opt/fabrica/app` |
| Base de datos | `/opt/fabrica/datos/fabrica.db` |
| `.env` | `/opt/fabrica/config/.env`, de `fabrica`, con permisos 600 |
| Carpeta de Claude Code de la fábrica | `/opt/fabrica/.claude` |
| Respaldos nocturnos (3:00, se guardan los últimos 7) | `/var/backups/fabrica/fabrica-AAAA-MM-DD.db` |
| Respaldos previos a cada despliegue (se guardan los últimos 5) | `/var/backups/fabrica/despliegues/` |
| Registro de despliegues | `/opt/fabrica/despliegues.log` |
| Oficina, API y WebSocket | `127.0.0.1:8787`, publicado por Tailscale Serve en `https://jt-factory.<tu-tailnet>.ts.net` |
| Webhooks | `127.0.0.1:3001`, publicado por Tailscale Funnel en `https://jt-factory.<tu-tailnet>.ts.net:8443/webhooks/` |

---

## Antes de empezar

Necesitas:

- La IP pública del VPS, del panel de Contabo.
- Tu llave SSH en el PC: `$HOME\.ssh\jt_factory_oracle`.
- La consola VNC del panel de Contabo, por si quedas sin acceso.
- Antes de pasos grandes, un snapshot desde el panel de Contabo.

En los comandos, reemplaza `<IP>` por la IP pública y `<tu-tailnet>` por el nombre de tu tailnet. El nombre de la tailnet lo ves en el panel de Tailscale, en DNS.

## 1. Copiar los scripts al servidor

**PC**:

```powershell
scp -i $HOME\.ssh\jt_factory_oracle -r scripts\servidor root@<IP>:/root/
```

Debes ver la lista de archivos copiados (`preparar-servidor.sh`, `desplegar.sh`…).

## 2. Preparar el servidor

**Servidor (root)**. Entra con `ssh -i $HOME\.ssh\jt_factory_oracle root@<IP>` y ejecuta:

```bash
bash /root/servidor/preparar-servidor.sh
```

Debes ver una lista de pasos `==>` que termina en `Listo. Sigue con LEEME.md (paso 3…)`. Tarda unos minutos.

- En el paso de la llave de despliegue aparece una línea `ssh-ed25519 AAAA… jt-factory despliegue`. Es la llave **pública**: la usarás en el paso 5.
- En el paso de los usuarios aparece `sudo de fabrica: /usr/bin/systemctl stop fabrica, /usr/bin/systemctl start fabrica, /usr/bin/systemctl restart fabrica`. Es lo único que `fabrica` puede hacer con sudo.
- También aparece `AVISO: johan todavía no tiene contraseña`. Es normal: la pones ahora.
- Al final, `ufw status` muestra `22/tcp ALLOW` y `Anywhere on tailscale0 ALLOW`.
- El script no toca `/etc/ssh/sshd_config.d/00-jt-factory.conf`.

Ponle a `johan` su contraseña para sudo. **Servidor (root)**:

```bash
passwd johan
```

Escríbela dos veces; no se ve mientras la escribes. Debes ver `passwd: password updated successfully`. Guárdala en tu gestor de contraseñas.

- **Esta contraseña es solo para `sudo`.** SSH sigue siendo solo con llave: `00-jt-factory.conf` tiene `PasswordAuthentication no`, así que nadie puede entrar por SSH con esta contraseña.
- Desde ahora, cada `sudo` de johan la pide; sudo la recuerda unos minutos por sesión.

Antes de seguir, comprueba que `johan` entra. **PC**, en otra ventana:

```powershell
ssh -i $HOME\.ssh\jt_factory_oracle johan@<IP>
sudo whoami
```

`ssh` entra sin pedir contraseña: usa tu llave. `sudo` sí la pide, y después debe responder `root`.

## 3. Conectar Tailscale

1. Crea tu cuenta en [tailscale.com](https://tailscale.com), por ejemplo con GitHub o Google. Es gratis para uso personal.
2. Instala Tailscale en tu PC y en tu celular, y entra con la misma cuenta.
3. **Servidor (johan)**:

   ```bash
   sudo tailscale up --hostname=jt-factory
   ```

   Aparece un enlace `https://login.tailscale.com/a/…`. Ábrelo en el PC y autoriza el equipo.

4. En el [panel de Tailscale](https://login.tailscale.com/admin):
   - **Machines → jt-factory → ⋯ → Disable key expiry**. Sin esto, el servidor se desconecta a los 180 días.
   - **DNS**: activa *MagicDNS* y *HTTPS Certificates*.
   - **Access controls**: la política debe dar el atributo `funnel` a tus equipos. La política por defecto ya lo trae. Si en el paso 8 `tailscale funnel` muestra un enlace para habilitarlo, ábrelo y acepta.
5. **Servidor (johan)**: `tailscale status` debe listar `jt-factory`, tu PC y tu celular.
6. **PC**: prueba SSH por Tailscale.

   ```powershell
   ssh -i $HOME\.ssh\jt_factory_oracle johan@jt-factory
   ```

   Debes entrar igual que por la IP pública.

## 4. Cerrar SSH hacia internet

**Servidor (johan)**, conectado **por Tailscale** (`ssh … johan@jt-factory`):

```bash
sudo bash /root/servidor/cerrar-ssh-publico.sh
```

Antes de cambiar nada, el script revisa varias cosas. Si alguna falla, se detiene y no cambia nada:

- que `tailscale0` existe y está conectado;
- que `johan` tiene llave, sudo y contraseña para sudo (sin ella, al cerrar root nadie podría administrar el servidor);
- que tu sesión llega por Tailscale.

Si todo está bien, termina en `Listo. SSH solo por Tailscale`.

Comprueba desde el **PC**:

- `ssh -i $HOME\.ssh\jt_factory_oracle root@<IP>` ya no conecta: se queda esperando. Cancélalo con Ctrl+C.
- `ssh -i $HOME\.ssh\jt_factory_oracle johan@jt-factory` sigue funcionando.

Si quedas sin acceso, entra por la consola VNC de Contabo.

## 5. Llave de despliegue en GitHub

1. Si no anotaste la llave pública, **Servidor (johan)**: `sudo cat /opt/fabrica/.ssh/jt_factory_despliegue.pub`.
2. En GitHub: **JT-FACTORY → Settings → Deploy keys → Add deploy key**.
   - Title: `jt-factory (servidor)`.
   - Key: la línea `ssh-ed25519 …`.
   - **No** marques *Allow write access*.
3. **Servidor (johan)**:

   ```bash
   sudo -u fabrica -i ssh -T git@github.com
   ```

   Debes ver `Hi JohanTaborda/JT-FACTORY! You've successfully authenticated, but GitHub does not provide shell access.`

## 6. El `.env` del servidor

El servidor usa tokens propios, distintos de los del PC. Si uno se filtra, lo revocas sin tocar el otro entorno.

**Servidor (johan)**. Este comando crea el `.env` con `SESSION_SECRET` y `GITHUB_WEBHOOK_SECRET` aleatorios, sin mostrarlos, y con las rutas del servidor:

```bash
sudo -u fabrica bash -c 'umask 077; f=/opt/fabrica/config/.env; [ -e "$f" ] && { echo "Ya existe $f"; exit 1; }; { echo "SESSION_SECRET=$(openssl rand -hex 32)"; echo "GITHUB_WEBHOOK_SECRET=$(openssl rand -hex 32)"; echo "DATABASE_PATH=/opt/fabrica/datos/fabrica.db"; echo "DIR_RESPALDOS=/var/backups/fabrica"; } > "$f"; echo "Creado $f"'
```

Prepara los tokens:

- **GitHub**: en *Settings → Developer settings → Fine-grained tokens*, crea un token nuevo llamado `jt-factory servidor`.
  - Solo lectura y solo para los repositorios que elijas.
  - Permisos: *Pull requests: Read* y *Actions: Read*.
  - Vencimiento: el que prefieras. La fábrica lee la fecha que GitHub envía en cada respuesta y abre en la bandeja la alerta «El token de GitHub vence en N días» 30 días antes.
- **Claude**: en tu **PC**, ejecuta `claude setup-token`. Anota la fecha de hoy (AAAA-MM-DD).
- **Healthchecks.io** (opcional, recomendado):
  1. Crea una cuenta gratis y un chequeo `jt-factory`, con período de 5 minutos y gracia de 10.
  2. Copia su *Ping URL* (`https://hc-ping.com/…`).

Abre el `.env` en el **Servidor (johan)**:

```bash
sudo -u fabrica nano /opt/fabrica/config/.env
```

Agrega una línea por variable, con su valor después del `=`, sin comillas:

```
GITHUB_TOKEN=
CLAUDE_CODE_OAUTH_TOKEN=
CLAUDE_TOKEN_FECHA=
HEALTHCHECK_URL=
```

Guarda con Ctrl+O y Enter, y sal con Ctrl+X. `ADMIN_PASSWORD_HASH` se agrega en el paso 7.

- Nunca agregues `ANTHROPIC_API_KEY`.
- `FABRICA_ENV_FILE`, `NODE_ENV` y `CLAUDE_CONFIG_DIR` no van aquí: los pone el servicio.
- `GITHUB_REPOS` elige qué repositorios sigue la fábrica. Agrégala después del primer despliegue, como explica "Mantenimiento".

## 7. Primer despliegue

1. **Servidor (johan)**. Descarga el código e instala las dependencias para generar el hash de tu contraseña:

   ```bash
   sudo -u fabrica -i bash -c 'git clone git@github.com:JohanTaborda/JT-FACTORY.git /opt/fabrica/app && cd /opt/fabrica/app && git checkout --detach origin/main && COREPACK_ENABLE_DOWNLOAD_PROMPT=0 HUSKY=0 pnpm install --frozen-lockfile --prod=false'
   sudo -u fabrica -i bash -c 'cd /opt/fabrica/app/apps/server && pnpm crear-hash'
   ```

   Cada comando va en una sola línea: con `sudo -u fabrica -i`, un salto de línea dentro de las comillas rompe el comando (`fatal: Too many arguments`).

   `crear-hash` pide la contraseña dos veces, sin mostrarla, e imprime solo el hash (`scrypt$…`). Agrégalo al `.env` como `ADMIN_PASSWORD_HASH=…` con `sudo -u fabrica nano /opt/fabrica/config/.env`.

2. Despliega la última versión publicada (la etiqueta `vX.Y.Z` más reciente de `main`):

   ```bash
   sudo -u fabrica -i fabrica-desplegar
   ```

   Debes ver los pasos de instalación, compilación y revisión de tipos, y al final una línea así:

   ```
   AAAA-MM-DD HH:MM:SS | v0.10.0 (abc1234) | ok | /salud responde la versión 0.10.0
   ```

3. Comprueba:

   ```bash
   systemctl status fabrica --no-pager   # active (running)
   curl -s http://127.0.0.1:8787/salud    # {"estado":"ok","version":"…","base":"ok"}
   ```

Si algo falla, el script lo dice y lo deja anotado en `/opt/fabrica/despliegues.log`. El registro del servicio se ve con `sudo journalctl -u fabrica -n 100 --no-pager`.

## 8. Publicar con Tailscale (Serve y Funnel)

**Servidor (johan)**:

```bash
sudo bash /opt/fabrica/app/scripts/servidor/serve-funnel.sh
```

El script configura la oficina en el puerto 443, solo para la tailnet, y en el 8443 publica solo `/webhooks`. Después lo comprueba. Debes ver, resumido:

```
==> Revisando la configuración de Tailscale
    Funnel solo en jt-factory.<tu-tailnet>.ts.net:8443/webhooks; la oficina (443) es solo de la tailnet.
==> Comprobando que la oficina no responde en el puerto público (dentro de la tailnet)
    :8443/ → 404
    :8443/index.html → 404
    … (salud, login, api/salud, api/estado, api/login, api/ws, api/webhooks/github, webhooks/sentry)
==> Comprobando que el webhook llega como /webhooks/github
    :8443/webhooks/github → llega al servidor (dentro de la tailnet; 401 sin firma, como debe ser).
    https://jt-factory.<tu-tailnet>.ts.net/salud → 200 (la oficina responde dentro de la tailnet).
==> Comprobando desde fuera de la tailnet (la entrada pública de Funnel)
    Entrada pública de Funnel: <IP>.
    :8443/ → 404
    … (las mismas rutas, todas 404)
    https://jt-factory.<tu-tailnet>.ts.net (oficina) → no responde desde internet (000).
    :8443/webhooks/github → llega al servidor (desde internet; 401 sin firma, como debe ser).
==> Listo
```

Qué comprueba:

- **Que la oficina no quedó pública, siempre.** Revisa la configuración y que todas las rutas de la oficina respondan 404 en el 8443. Lo hace dentro de la tailnet, con cada forma del prefijo que prueba, y desde fuera, por la entrada pública de Funnel, como llegaría cualquiera desde internet. También comprueba que la oficina (443) no responde desde internet.
- **Si la oficina quedara pública**, el script apaga Funnel, deja la oficina solo en la tailnet y se detiene con un `ERROR`.
- **El prefijo `/webhooks` llega completo.** Un aviso a `:8443/webhooks/github` debe llegar al servidor como `/webhooks/github`, sin perder ni duplicar el prefijo. Si con un destino la ruta no llega, el script prueba el otro. Si ninguno funciona, apaga Funnel y te avisa.
- **El DNS público puede tardar.** Para comprobar desde fuera, el script espera a que el DNS público publique el nombre del servidor, hasta 4 minutos. Si no alcanza, termina con un aviso: Funnel queda configurado y comprobado dentro de la tailnet. Vuelve a correr el script en unos minutos o haz la prueba del celular del paso 10.
- **Puedes revisar la configuración cuando quieras** con `tailscale serve status` y `tailscale funnel status`. Solo `:8443/webhooks` debe decir *Funnel on*.

## 9. Webhook de GitHub

En cada repositorio que sigue la fábrica: **Settings → Webhooks → Add webhook**.

- **Payload URL**: `https://jt-factory.<tu-tailnet>.ts.net:8443/webhooks/github`.
- **Content type**: `application/json`.
- **Secret**: el valor de `GITHUB_WEBHOOK_SECRET`. Lo ves en el **Servidor (johan)** con `sudo -u fabrica grep '^GITHUB_WEBHOOK_SECRET=' /opt/fabrica/config/.env`. Cópialo sin el nombre de la variable.
- **Events**: *Let me select individual events* → *Pull requests* y *Workflow runs*.

Al guardar, GitHub envía un *ping*. En **Recent Deliveries** debe aparecer con ✓ y respuesta 200.

## 10. Comprobar que la fase 10 está terminada

1. **Desde el celular**, con tu PC apagado y Tailscale encendido en el celular:
   - Abre `https://jt-factory.<tu-tailnet>.ts.net`.
   - Inicia sesión y comprueba que ves el estado real.
   - Habla con un coordinador, por ejemplo Mariana: debe responder. Eso confirma que Claude funciona con el servicio endurecido. Si no responde, revisa `sudo journalctl -u fabrica -n 100` y busca `EROFS` o `read-only`.
   - El diseño para celular llega en la fase 12.
2. **El webhook**: abre un PR de prueba. En segundos, "PRs por revisar" sube y llega la tarjeta a la bandeja. En GitHub, la entrega del webhook aparece con ✓.
3. **Sin Tailscale**: apaga Tailscale en el celular y usa datos móviles.
   - `https://jt-factory.<tu-tailnet>.ts.net` no responde.
   - `https://jt-factory.<tu-tailnet>.ts.net:8443/` responde 404.
   - `https://jt-factory.<tu-tailnet>.ts.net:8443/webhooks/github` responde 404: el navegador pide con GET y solo se acepta POST firmado.
4. **Reinicio**: en el **Servidor (johan)**, ejecuta `sudo reboot`. En uno o dos minutos la oficina vuelve sola y `systemctl status fabrica` dice `active (running)`.
5. **Respaldo**: al día siguiente, en el **Servidor (johan)**, ejecuta `ls -l /var/backups/fabrica`. Debe estar `fabrica-AAAA-MM-DD.db` con la fecha de hoy.
   - Si un respaldo falla, aparece un hito en Actividad.
   - Si falla dos noches seguidas, llega una tarjeta a la bandeja. Se cierra sola con el siguiente respaldo que funcione.
6. **Healthchecks.io**: el chequeo aparece en verde (*up*). Si el servidor deja de avisar, te llega un correo.

---

## Mantenimiento

**Desplegar una versión publicada.** Ejecuta en el **Servidor (johan)**:

```bash
sudo -u fabrica -i fabrica-desplegar v0.10.0   # una versión
sudo -u fabrica -i fabrica-desplegar           # la última publicada
cat /opt/fabrica/despliegues.log               # qué se desplegó y qué pasó
```

El servicio se detiene unos segundos mientras se respalda la base. Antes de un despliegue grande, toma un snapshot en Contabo.

Si la versión nueva no responde `/salud` en 90 segundos, el script vuelve solo:

- vuelve a la versión anterior;
- restaura la base de antes de migrar;
- anota en el registro qué versión quedó y por qué.

**Registro del servicio:** `sudo journalctl -u fabrica -f` en el **Servidor (johan)**.

**Traer el último respaldo al PC (una vez por semana).** Ejecuta en el **PC**, con Tailscale encendido:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\servidor\traer-respaldo.ps1
```

Lo guarda en `Documents\JT-Factory\respaldos` y comprueba que la copia sea idéntica (SHA-256). Debes ver `Listo: …\fabrica-AAAA-MM-DD.db (… MB, SHA-256 verificado)`. Con `-Destino D:\otra\carpeta` lo guardas en otro lugar.

**Restaurar un respaldo a mano.** En el **Servidor (johan)**:

```bash
sudo systemctl stop fabrica
sudo -u fabrica cp /var/backups/fabrica/fabrica-AAAA-MM-DD.db /opt/fabrica/datos/fabrica.db
sudo -u fabrica rm -f /opt/fabrica/datos/fabrica.db-wal /opt/fabrica/datos/fabrica.db-shm
sudo systemctl start fabrica
```

**Aplicar cambios de estos scripts o del servicio.** Vuelve a ejecutar la preparación; es segura de repetir. En el **Servidor (johan)**:

```bash
sudo bash /opt/fabrica/app/scripts/servidor/preparar-servidor.sh
sudo systemctl restart fabrica
```

**Actualizar Node 24 a su última versión.** En el **Servidor (johan)**:

```bash
sudo ACTUALIZAR_NODE=1 bash /opt/fabrica/app/scripts/servidor/preparar-servidor.sh
```

**Cambiar un token.** Reemplázalo en el `.env` y reinicia. En el **Servidor (johan)**:

```bash
sudo -u fabrica nano /opt/fabrica/config/.env
sudo systemctl restart fabrica
```

**Elegir qué repositorios sigue la fábrica (`GITHUB_REPOS`).** Un token de permisos finos también lee los repositorios públicos ("Also includes public repositories (read-only)"): los tuyos y aquellos donde colaboras, aunque no los elijas. El token da el permiso; `GITHUB_REPOS` elige qué se sigue. Sin ella, se sigue todo lo que ve el token.

- Agrega en el `.env` una línea con los repositorios `dueño/nombre` separados por coma, por ejemplo `GITHUB_REPOS=JohanTaborda/factory-pruebas,JohanTaborda/Iush-Mentor`. Luego reinicia con los mismos dos comandos de arriba (`nano` y `sudo systemctl restart fabrica`).
- Al arrancar, el registro dice `GITHUB_REPOS: la fábrica solo sigue …`.
- Si pusiste uno que el token no ve, ese repositorio no se sigue. El registro lo avisa en cada consulta, y Actividad lo avisa una sola vez mientras la situación no cambie.
- Un repositorio que sale (de la lista o del token) queda **fuera de seguimiento**: sus tarjetas pendientes se cierran con el motivo en el historial y sus PRs abiertos dejan de contar en "PRs por revisar". Los fusionados siguen contando en "Entregado (semana)".
- En Actividad queda una sola línea por cambio, por ejemplo «3 repositorios fuera de seguimiento». Con un clic se despliegan los nombres.
- Si lo vuelves a agregar, vuelve con sus PRs abiertos y sus tarjetas.
- Los webhooks de un repositorio que no se sigue se responden con 202 sin cambiar nada.
- Para seguir todos otra vez, borra la línea (o déjala vacía) y reinicia.
