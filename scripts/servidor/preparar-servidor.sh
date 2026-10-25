#!/usr/bin/env bash
# Deja un Ubuntu 24.04 recién creado listo para la fábrica (sección "Despliegue 24/7").
#
# Lo ejecuta root (o johan con sudo) desde la carpeta scripts/servidor copiada al servidor:
#   sudo bash preparar-servidor.sh
#
# Se puede correr varias veces sin romper nada: cada paso revisa lo que ya está hecho. Sirve
# también para rehacer el servidor en otro VPS.
#
# Qué hace:
#   - Zona horaria America/Bogota y 4 GB de swap (vm.swappiness=10).
#   - Usuario johan (sudo con contraseña, que pones tú con "passwd johan"; SSH solo con las
#     llaves de root) y usuario fabrica (sin contraseña), dueño de /opt/fabrica y
#     /var/backups/fabrica, que con sudo solo puede detener, arrancar y reiniciar su servicio.
#   - Actualizaciones de seguridad automáticas, con reinicio a las 4:00 si hace falta.
#   - Firewall ufw: todo lo entrante cerrado salvo Tailscale, y el 22 abierto hasta que corras
#     cerrar-ssh-publico.sh.
#   - Node 24 (de nodejs.org, con su suma SHA-256), pnpm con corepack, git, sqlite3 y jq.
#   - Tailscale con su instalador oficial (sin "tailscale up": eso lo haces tú).
#   - La llave de despliegue de fabrica (solo lectura en GitHub), el servicio de systemd y el
#     comando fabrica-desplegar.
#
# No toca /etc/ssh/sshd_config.d/00-jt-factory.conf ni ningún .env.
#
# Si termina, la última línea es "==> Listo: servidor preparado". Si cualquier comando falla, dice
# cuál y en qué línea, y avisa "INCOMPLETO": se puede volver a correr. Las pruebas que no
# necesitan un servidor están en pruebas/preparar-servidor.test.sh.
set -Eeuo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly AQUI
readonly NODE_MAYOR=24
readonly BASE=/opt/fabrica
readonly RESPALDOS=/var/backups/fabrica
# Lo crea cerrar-ssh-publico.sh: desde entonces el 22 no se vuelve a abrir.
readonly MARCA_SSH_CERRADO=/etc/jt-factory/ssh-publico-cerrado
# Huella ED25519 publicada por GitHub (docs.github.com, "GitHub's SSH key fingerprints").
readonly HUELLA_GITHUB='SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU'

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
abortar() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# Ningún corte en silencio: un comando que falla dice cuál fue, y si el script no llega al final
# lo avisa (también con "| tee", donde el código de salida que se ve es el de tee).
TERMINADO=0
al_fallar() { printf '\nERROR: falló «%s» (línea %s, código %s).\n' "$BASH_COMMAND" "$1" "$2" >&2; }
al_salir() {
  local codigo=$?
  ((TERMINADO)) && return 0
  printf '\n==> INCOMPLETO: preparar-servidor.sh no llegó al final (código %s). Revisa el ERROR de arriba; se puede volver a correr.\n' "$codigo" >&2
}
instalar_trampas() {
  trap 'al_fallar "$LINENO" "$?"' ERR
  trap al_salir EXIT
}
terminar() {
  TERMINADO=1
  paso "Listo: servidor preparado. Sigue con LEEME.md (paso 3: conectar Tailscale)."
}

# huella_de <archivo known_hosts>: la huella SHA256 de su primera llave, o nada si no tiene.
huella_de() {
  local huella
  huella="$(ssh-keygen -lf "$1" 2>/dev/null | awk 'NR == 1 {print $2}')" || true
  printf '%s' "$huella"
}

# known_hosts_github <json de api.github.com/meta> <destino>: escribe el known_hosts de GitHub
# (github.com por el 22 y ssh.github.com por el 443, que usan la misma llave) solo si la huella
# es la que publica GitHub; si no, se detiene sin dejar el archivo.
known_hosts_github() {
  local llave
  llave="$(grep -oE '"ssh-ed25519 [A-Za-z0-9+/]+=*"' "$1" | sed -n 1p | tr -d '"')" || true
  [[ -n "$llave" ]] || abortar "GitHub no publicó su llave ed25519 en api.github.com/meta."
  printf 'github.com %s\n[ssh.github.com]:443 %s\n' "$llave" "$llave" > "$2.nuevo"
  local huella
  huella="$(huella_de "$2.nuevo")"
  if [[ "$huella" != "$HUELLA_GITHUB" ]]; then
    rm -f "$2.nuevo"
    abortar "La llave de github.com (${huella:-sin huella}) no es la publicada por GitHub ($HUELLA_GITHUB)."
  fi
  mv -f "$2.nuevo" "$2"
}

verificar_sistema() {
  [[ $EUID -eq 0 ]] || abortar "Ejecútalo como root o con sudo."
  # shellcheck disable=SC1091
  . /etc/os-release
  [[ "${ID:-}" == ubuntu && "${VERSION_ID:-}" == 24.04 ]] || abortar "Este script es para Ubuntu 24.04 (este es ${PRETTY_NAME:-desconocido})."
  for archivo in fabrica.service desplegar.sh; do
    [[ -f "$AQUI/$archivo" ]] || abortar "Falta $archivo junto a este script (copia la carpeta scripts/servidor completa)."
  done
}

configurar_zona_horaria() {
  paso "Zona horaria America/Bogota"
  timedatectl set-timezone America/Bogota
  info "$(date)"
}

instalar_paquetes() {
  paso "Paquetes del sistema"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -y -q --no-install-recommends \
    ca-certificates curl git sqlite3 jq ufw unattended-upgrades xz-utils \
    build-essential python3
}

configurar_swap() {
  paso "Swap de 4 GB"
  if swapon --show=NAME --noheadings | grep -x /swapfile >/dev/null; then
    info "/swapfile ya está activo."
  else
    if [[ ! -f /swapfile ]]; then
      fallocate -l 4G /swapfile
      chmod 600 /swapfile
      mkswap /swapfile >/dev/null
    fi
    swapon /swapfile
    info "/swapfile activado."
  fi
  grep -qE '^/swapfile[[:space:]]' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-jt-factory.conf
  sysctl -q -p /etc/sysctl.d/99-jt-factory.conf
}

instalar_sudoers() {
  # instalar_sudoers <archivo en /etc/sudoers.d> <contenido>: valida la regla con visudo antes de
  # instalarla y, ya instalada, toda la configuración de sudo; si algo falla, la quita.
  local tmp
  tmp="$(mktemp)"
  printf '%s\n' "$2" > "$tmp"
  visudo -cqf "$tmp" || { rm -f "$tmp"; abortar "La regla de sudo para $1 no es válida."; }
  install -m 440 -o root -g root "$tmp" "/etc/sudoers.d/$1"
  rm -f "$tmp"
  visudo -cq || { rm -f "/etc/sudoers.d/$1"; abortar "La configuración de sudo quedó inválida con $1; se quitó."; }
}

crear_usuarios() {
  paso "Usuarios johan y fabrica"
  if ! id johan >/dev/null 2>&1; then
    adduser --disabled-password --gecos 'Johan (administracion)' johan
  fi
  usermod -aG sudo johan
  # El sudo de johan pide su contraseña (la regla del grupo sudo de Ubuntu). Una versión anterior
  # de este script dejaba una regla sin contraseña: se quita si existe.
  rm -f /etc/sudoers.d/90-jt-factory-johan

  install -d -m 700 -o johan -g johan /home/johan/.ssh
  touch /home/johan/.ssh/authorized_keys
  if [[ -s /root/.ssh/authorized_keys ]]; then
    # Agrega las llaves de root que johan todavía no tenga, sin duplicarlas.
    while IFS= read -r llave || [[ -n "$llave" ]]; do
      [[ -z "$llave" || "$llave" == \#* ]] && continue
      grep -qxF -- "$llave" /home/johan/.ssh/authorized_keys || printf '%s\n' "$llave" >> /home/johan/.ssh/authorized_keys
    done < /root/.ssh/authorized_keys
  fi
  chown johan:johan /home/johan/.ssh/authorized_keys
  chmod 600 /home/johan/.ssh/authorized_keys
  [[ -s /home/johan/.ssh/authorized_keys ]] || abortar "johan quedó sin llaves SSH: root no tiene /root/.ssh/authorized_keys."
  info "johan: $(wc -l < /home/johan/.ssh/authorized_keys) llave(s) SSH."

  if ! id fabrica >/dev/null 2>&1; then
    adduser --system --group --home "$BASE" --shell /bin/bash --disabled-password fabrica
  fi
  # johan lee los respaldos (grupo fabrica); el .env sigue siendo solo de fabrica.
  usermod -aG fabrica johan
  # fabrica no tiene sudo: solo puede detener, arrancar y reiniciar su propio servicio (desplegar.sh).
  # Con argumentos fijos, sudo solo acepta exactamente estos tres comandos.
  instalar_sudoers 91-jt-factory-fabrica '# JT Factory: fabrica solo detiene, arranca y reinicia su servicio al desplegar.
fabrica ALL=(root) NOPASSWD: /usr/bin/systemctl stop fabrica, /usr/bin/systemctl start fabrica, /usr/bin/systemctl restart fabrica'
  info "sudo de fabrica: $(sudo -l -U fabrica | sed -n 's/^[[:space:]]*(root) NOPASSWD: //p')"

  if [[ "$(passwd -S johan | awk '{print $2}')" == P ]]; then
    info "johan tiene contraseña para sudo."
  else
    info "AVISO: johan todavía no tiene contraseña, así que su sudo no funciona."
    info "       Pónsela ahora como root: passwd johan (LEEME.md, paso 2). SSH sigue siendo solo con llave."
  fi
}

crear_carpetas() {
  paso "Carpetas de la fábrica"
  install -d -m 750 -o fabrica -g fabrica "$BASE" "$BASE/app" "$BASE/datos" "$BASE/.claude"
  install -d -m 700 -o fabrica -g fabrica "$BASE/config" "$BASE/.ssh"
  install -d -m 750 -o fabrica -g fabrica "$RESPALDOS" "$RESPALDOS/despliegues"
  if [[ -f "$BASE/config/.env" ]]; then
    chown fabrica:fabrica "$BASE/config/.env"
    chmod 600 "$BASE/config/.env"
    info "$BASE/config/.env existe (no se lee ni se modifica; solo se asegura 600 y su dueño)."
  else
    info "Falta $BASE/config/.env: lo escribes tú (ver LEEME.md, paso 6)."
  fi
}

preparar_llave_despliegue() {
  paso "Llave de despliegue de fabrica (solo lectura en GitHub)"
  local ssh="$BASE/.ssh" meta servidor=github.com puerto=22
  if [[ ! -f "$ssh/jt_factory_despliegue" ]]; then
    sudo -u fabrica ssh-keygen -q -t ed25519 -N '' -C 'jt-factory despliegue' -f "$ssh/jt_factory_despliegue"
    info "Llave nueva creada."
  fi
  # La llave del host de GitHub se lee por HTTPS (no con ssh-keyscan, que puede no traer nada si
  # el puerto 22 no sale) y solo se acepta si su huella es la que publica GitHub.
  meta="$(mktemp)"
  curl -fsS --max-time 20 -o "$meta" https://api.github.com/meta \
    || { rm -f "$meta"; abortar "No pude leer las llaves SSH de GitHub en https://api.github.com/meta."; }
  known_hosts_github "$meta" "$ssh/known_hosts"
  rm -f "$meta"
  chown fabrica:fabrica "$ssh/known_hosts"
  chmod 644 "$ssh/known_hosts"
  info "known_hosts de GitHub con la huella publicada ($HUELLA_GITHUB)."
  # Si el puerto 22 hacia GitHub no sale, se usa ssh.github.com por el 443 (la misma llave).
  if ! timeout 10 bash -c 'exec 3<>/dev/tcp/github.com/22' 2>/dev/null; then
    servidor=ssh.github.com
    puerto=443
    info "El puerto 22 hacia GitHub no responde: se usa ssh.github.com por el 443."
  fi
  cat > "$ssh/config" <<CONFIG
# GitHub con la llave de despliegue del repositorio JT-FACTORY (solo lectura).
Host github.com
  HostName $servidor
  Port $puerto
  User git
  IdentityFile ~/.ssh/jt_factory_despliegue
  IdentitiesOnly yes
CONFIG
  chown fabrica:fabrica "$ssh/config"
  chmod 600 "$ssh/config"
  info "Llave pública (agrégala en GitHub como deploy key de solo lectura):"
  info "$(cat "$ssh/jt_factory_despliegue.pub")"
}

configurar_actualizaciones() {
  paso "Actualizaciones de seguridad automáticas (reinicio a las 4:00 si hace falta)"
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT
  cat > /etc/apt/apt.conf.d/52jt-factory-unattended-upgrades <<'APT'
// JT Factory: si una actualización pide reiniciar, se reinicia de madrugada; la fábrica vuelve sola.
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
APT
  systemctl enable --now unattended-upgrades >/dev/null
}

configurar_firewall() {
  paso "Firewall ufw"
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  ufw allow in on tailscale0 comment 'Tailscale' >/dev/null
  if [[ -f "$MARCA_SSH_CERRADO" ]]; then
    info "El 22 ya se cerró hacia internet (cerrar-ssh-publico.sh): no se vuelve a abrir."
  else
    ufw allow 22/tcp comment 'SSH temporal: se cierra con cerrar-ssh-publico.sh' >/dev/null
    info "El 22 queda abierto hasta que SSH funcione por Tailscale."
  fi
  ufw --force enable >/dev/null
  ufw status verbose | sed 's/^/    /'
}

instalar_node() {
  paso "Node $NODE_MAYOR y pnpm"
  if command -v node >/dev/null 2>&1 && [[ "$(node -v)" == "v$NODE_MAYOR."* && -z "${ACTUALIZAR_NODE:-}" ]]; then
    info "Node $(node -v) ya está instalado (ACTUALIZAR_NODE=1 instala la última $NODE_MAYOR.x)."
  else
    local url="https://nodejs.org/dist/latest-v$NODE_MAYOR.x" tmp archivo
    tmp="$(mktemp -d)"
    curl -fsSL -o "$tmp/SHASUMS256.txt" "$url/SHASUMS256.txt"
    archivo="$(grep -oE "node-v$NODE_MAYOR\.[0-9]+\.[0-9]+-linux-x64\.tar\.xz" "$tmp/SHASUMS256.txt" | sed -n 1p)" || true
    [[ -n "$archivo" ]] || abortar "No encontré Node $NODE_MAYOR para linux-x64 en nodejs.org."
    curl -fsSL -o "$tmp/$archivo" "$url/$archivo"
    (cd "$tmp" && grep " $archivo\$" SHASUMS256.txt | sha256sum -c --quiet -) || abortar "La suma SHA-256 de $archivo no coincide."
    tar -xJf "$tmp/$archivo" -C /usr/local --strip-components=1 --no-same-owner \
      --exclude='*/CHANGELOG.md' --exclude='*/README.md' --exclude='*/LICENSE'
    rm -rf "$tmp"
    info "Node $(node -v) instalado en /usr/local."
  fi
  # pnpm con corepack: la versión exacta sale del campo packageManager del repositorio.
  corepack enable
  info "corepack $(corepack --version) activo (pnpm se descarga al primer uso)."
}

instalar_tailscale() {
  paso "Tailscale"
  if command -v tailscale >/dev/null 2>&1; then
    info "Tailscale $(tailscale version | sed -n 1p) ya está instalado."
  else
    curl -fsSL https://tailscale.com/install.sh | sh
  fi
  systemctl enable --now tailscaled >/dev/null
  if tailscale status >/dev/null 2>&1; then
    info "Conectado a la tailnet."
  else
    info "Falta conectarlo: sudo tailscale up --hostname=jt-factory (LEEME.md, paso 3)."
  fi
}

instalar_servicio() {
  paso "Servicio fabrica y comando fabrica-desplegar"
  install -m 644 -o root -g root "$AQUI/fabrica.service" /etc/systemd/system/fabrica.service
  install -m 755 -o root -g root "$AQUI/desplegar.sh" /usr/local/bin/fabrica-desplegar
  systemctl daemon-reload
  systemctl enable fabrica.service >/dev/null 2>&1
  info "fabrica.service activado al arrancar (arranca con el primer despliegue)."
  if systemctl is-active --quiet fabrica; then
    info "Ya está corriendo: si cambió fabrica.service, aplícalo con sudo systemctl restart fabrica."
  fi
}

main() {
  instalar_trampas
  verificar_sistema
  configurar_zona_horaria
  instalar_paquetes
  configurar_swap
  crear_usuarios
  crear_carpetas
  preparar_llave_despliegue
  configurar_actualizaciones
  configurar_firewall
  instalar_node
  instalar_tailscale
  instalar_servicio
  terminar
}

# Al cargarlo con "source" (las pruebas) solo define las funciones.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
