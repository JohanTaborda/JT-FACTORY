#!/usr/bin/env bash
# Cierra SSH hacia internet cuando ya funciona por Tailscale (sección "Endurecimiento del servidor").
#
# Lo ejecuta johan con sudo, conectado por Tailscale (ssh johan@jt-factory):
#   sudo bash cerrar-ssh-publico.sh
#
# Antes de tocar nada revisa que tailscale0 exista y esté conectado, que johan tenga su llave,
# sudo y contraseña para sudo, y que esta sesión no llegue por internet; si algo falta, no
# cambia nada. Después:
#   - En /etc/ssh/sshd_config.d/00-jt-factory.conf deja PermitRootLogin no, y mantiene
#     PasswordAuthentication no y KbdInteractiveAuthentication no.
#   - Valida la configuración con sshd -t antes de reiniciar SSH (si falla, deja el archivo como estaba).
#   - Quita la regla de ufw del puerto 22.
# Se puede correr varias veces. Si quedas sin acceso, entra por la consola VNC de Contabo.
set -euo pipefail

readonly CONF=/etc/ssh/sshd_config.d/00-jt-factory.conf
readonly MARCA=/etc/jt-factory/ssh-publico-cerrado

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
abortar() { printf '\nERROR: %s\nNo se cambió nada.\n' "$*" >&2; exit 1; }

# ¿La dirección es de Tailscale? (100.64.0.0/10 en IPv4 o fd7a:115c:a1e0::/48 en IPv6)
es_de_tailscale() {
  local ip="$1" a b
  if [[ "$ip" =~ ^([0-9]+)\.([0-9]+)\.[0-9]+\.[0-9]+$ ]]; then
    a="${BASH_REMATCH[1]}"
    b="${BASH_REMATCH[2]}"
    [[ "$a" -eq 100 && "$b" -ge 64 && "$b" -le 127 ]]
  else
    [[ "${ip,,}" == fd7a:115c:a1e0:* ]]
  fi
}

verificar() {
  paso "Revisiones antes de cerrar"
  [[ $EUID -eq 0 ]] || abortar "Ejecútalo con sudo."
  [[ -f "$CONF" ]] || abortar "No existe $CONF."
  ip link show tailscale0 >/dev/null 2>&1 || abortar "No existe la interfaz tailscale0: conecta Tailscale primero (LEEME.md, paso 3)."
  [[ "$(tailscale status --json 2>/dev/null | jq -r '.BackendState')" == Running ]] || abortar "Tailscale no está conectado (tailscale status)."
  info "Tailscale conectado: $(tailscale ip -4 2>/dev/null | sed -n 1p)."
  [[ -s /home/johan/.ssh/authorized_keys ]] || abortar "johan no tiene llaves en /home/johan/.ssh/authorized_keys."
  id -nG johan | tr ' ' '\n' | grep -x sudo >/dev/null || abortar "johan no está en el grupo sudo."
  # Su sudo pide contraseña: sin ella, al cerrar root nadie podría administrar el servidor por SSH.
  [[ "$(passwd -S johan | awk '{print $2}')" == P ]] || abortar "johan no tiene contraseña para sudo: pónsela con passwd johan (LEEME.md, paso 2)."
  info "johan tiene llave SSH, sudo y contraseña para sudo (SSH sigue siendo solo con llave)."

  # La sesión desde la que se corre debe llegar por Tailscale (o ser la consola de Contabo).
  local origen
  origen="$(who -m 2>/dev/null | sed -nE 's/.*\(([^)]+)\).*/\1/p')" || true
  if [[ -n "$origen" && "$origen" != :* ]]; then
    es_de_tailscale "$origen" || abortar "Esta sesión llega por internet ($origen). Conéctate por Tailscale (ssh johan@jt-factory) y vuelve a correrlo."
    info "Esta sesión llega por Tailscale ($origen)."
  else
    info "Sesión local (consola)."
  fi
}

# poner_opcion <Opción> <valor>: deja una sola línea "Opción valor" en el archivo.
poner_opcion() {
  local opcion="$1" valor="$2"
  if grep -Eiq "^[[:space:]#]*${opcion}[[:space:]]" "$CONF"; then
    sed -Ei "s/^[[:space:]#]*${opcion}[[:space:]].*/${opcion} ${valor}/I" "$CONF"
  else
    printf '%s %s\n' "$opcion" "$valor" >> "$CONF"
  fi
}

cerrar_ssh() {
  paso "SSH: sin root y sin contraseña"
  local copia
  copia="$(mktemp)"
  cp -p "$CONF" "$copia"
  poner_opcion PermitRootLogin no
  poner_opcion PasswordAuthentication no
  poner_opcion KbdInteractiveAuthentication no
  # En Ubuntu 24.04 SSH arranca por socket: sin esta carpeta, sshd -t falla aunque todo esté bien.
  install -d -m 755 /run/sshd
  if ! sshd -t; then
    cp -p "$copia" "$CONF"
    rm -f "$copia"
    abortar "sshd -t rechazó la configuración; $CONF quedó como estaba."
  fi
  rm -f "$copia"
  # La configuración que de verdad aplica sshd (00- se lee primero y gana sobre los demás archivos).
  local efectiva
  efectiva="$(sshd -T 2>/dev/null)" || abortar "sshd -T no pudo leer la configuración efectiva."
  for esperado in 'permitrootlogin no' 'passwordauthentication no' 'kbdinteractiveauthentication no'; do
    grep -qx "$esperado" <<<"$efectiva" || abortar "sshd no aplica \"$esperado\": revisa los demás archivos de /etc/ssh/sshd_config.d/."
  done
  systemctl restart ssh
  info "SSH reiniciado: root ya no entra y nadie entra con contraseña."
}

cerrar_puerto() {
  paso "Firewall: el 22 se cierra hacia internet"
  if ufw status | grep -E '^22/tcp' >/dev/null; then
    ufw --force delete allow 22/tcp >/dev/null
    info "Regla del 22 eliminada."
  else
    info "El 22 ya estaba cerrado."
  fi
  install -d -m 755 "$(dirname "$MARCA")"
  date -Iseconds > "$MARCA"
  ufw status verbose | sed 's/^/    /'
}

main() {
  verificar
  cerrar_ssh
  cerrar_puerto
  paso "Listo. SSH solo por Tailscale: ssh johan@jt-factory. Sin acceso: consola VNC de Contabo."
}

main "$@"
