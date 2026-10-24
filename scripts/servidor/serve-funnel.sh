#!/usr/bin/env bash
# Publica la fábrica con Tailscale (sección "Acceso privado con Tailscale").
#
# Lo ejecuta johan con sudo, con la fábrica ya desplegada y corriendo:
#   sudo bash serve-funnel.sh
#
#   - tailscale serve: la oficina (https://jt-factory.<tu-tailnet>.ts.net, puerto 443) hacia
#     127.0.0.1:PORT, solo dentro de tu tailnet.
#   - tailscale funnel: a internet solo la ruta /webhooks del puerto 8443, hacia el puerto de
#     webhooks (127.0.0.1:PUERTO_WEBHOOKS), que solo atiende /webhooks/github.
#
# Después lo comprueba: que la oficina no está en Funnel, que :8443/webhooks/github llega al
# servidor como /webhooks/github (sin perder ni duplicar el prefijo) y que :8443/ y
# :8443/api/salud responden 404. Si algo no cuadra, apaga Funnel y avisa. Se puede repetir.
set -euo pipefail

readonly ENV_FABRICA=/opt/fabrica/config/.env

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
abortar() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# valor_env <NOMBRE> <por defecto>: lee solo esa variable del .env (nunca las demás).
valor_env() {
  local valor=""
  if [[ -r "$ENV_FABRICA" ]]; then
    valor="$(sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENV_FABRICA" | tail -n 1)"
    valor="${valor%\"}"; valor="${valor#\"}"; valor="${valor%\'}"; valor="${valor#\'}"
  fi
  printf '%s' "${valor:-$2}"
}

# pedir <método> <puerto> <ruta>: código HTTP y cuerpo, entrando por la dirección de Tailscale del
# servidor (el mismo camino que usa Funnel para lo que llega de internet).
pedir() {
  local cuerpo=()
  [[ "$1" == POST ]] && cuerpo=(-H 'content-type: application/json' --data-binary '{}')
  curl -sS -o "$CUERPO" -w '%{http_code}' --max-time 10 -X "$1" "${cuerpo[@]}" \
    --resolve "$HOST:$2:$IP_TAILSCALE" "https://$HOST:$2$3" 2>/dev/null || printf '000'
}

configurar() {
  paso "Configurando Serve (oficina, solo tailnet) y Funnel (solo /webhooks)"
  # Se parte de cero para que repetir el script deje siempre lo mismo.
  tailscale serve reset
  tailscale serve --bg --https=443 "http://127.0.0.1:$PUERTO" >/dev/null
  tailscale funnel --bg --https=8443 --set-path=/webhooks "$1"
}

# La oficina nunca en Funnel; en 8443 solo /webhooks.
verificar_privacidad() {
  paso "Revisando qué queda público"
  local estado
  estado="$(tailscale serve status --json)"
  jq -e --arg h "$HOST" '
    ((.AllowFunnel // {}) | to_entries | map(select(.value)) | map(.key)) == [$h + ":8443"]
    and ((.Web[$h + ":8443"].Handlers // {}) | keys) == ["/webhooks"]
    and ((.Web[$h + ":443"].Handlers // {}) | keys) == ["/"]
  ' <<<"$estado" >/dev/null || { tailscale serve status; return 1; }
  info "Funnel solo en $HOST:8443/webhooks; la oficina (443) es solo de la tailnet."
}

# :8443/webhooks/github debe llegar al servidor de webhooks como /webhooks/github.
verificar_rutas() {
  paso "Comprobando las rutas de punta a punta"
  local codigo
  codigo="$(pedir POST 8443 /webhooks/github)"
  # Sin firma, el servidor responde 401 «Firma inválida» (o 503 si falta GITHUB_WEBHOOK_SECRET):
  # cualquiera de los dos prueba que llegó a /webhooks/github. Un 404 es que el prefijo se perdió o se duplicó.
  if [[ "$codigo" == 401 ]] && grep -q 'Firma inválida' "$CUERPO"; then
    info ":8443/webhooks/github → llega al servidor (401 sin firma, como debe ser)."
  elif [[ "$codigo" == 503 ]] && grep -q 'GITHUB_WEBHOOK_SECRET' "$CUERPO"; then
    info ":8443/webhooks/github → llega al servidor (503: falta GITHUB_WEBHOOK_SECRET en el .env)."
  else
    info ":8443/webhooks/github → $codigo $(cat "$CUERPO")"
    return 1
  fi
  for ruta in / /api/salud /salud /api/estado /webhooks/sentry; do
    codigo="$(pedir GET 8443 "$ruta")"
    [[ "$codigo" == 404 ]] || { info ":8443$ruta → $codigo (debía ser 404)"; return 1; }
    info ":8443$ruta → 404"
  done
  codigo="$(pedir GET 443 /salud)"
  [[ "$codigo" == 200 ]] || { info "https://$HOST/salud → $codigo (debía ser 200)"; return 1; }
  info "https://$HOST/salud → 200 (la oficina responde dentro de la tailnet)."
}

main() {
  [[ $EUID -eq 0 ]] || abortar "Ejecútalo con sudo."
  local estado
  estado="$(tailscale status --json 2>/dev/null)" || abortar "Tailscale no responde."
  [[ "$(jq -r .BackendState <<<"$estado")" == Running ]] || abortar "Tailscale no está conectado (LEEME.md, paso 3)."
  HOST="$(jq -r '.Self.DNSName | rtrimstr(".")' <<<"$estado")"
  IP_TAILSCALE="$(tailscale ip -4 | sed -n 1p)"
  PUERTO="$(valor_env PORT 8787)"
  PUERTO_WEBHOOKS="$(valor_env PUERTO_WEBHOOKS 3001)"
  CUERPO="$(mktemp)"
  trap 'rm -f "$CUERPO"' EXIT
  info "Servidor: $HOST ($IP_TAILSCALE). Oficina en 127.0.0.1:$PUERTO, webhooks en 127.0.0.1:$PUERTO_WEBHOOKS."
  curl -fsS --max-time 5 "http://127.0.0.1:$PUERTO/salud" >/dev/null || abortar "La fábrica no responde en 127.0.0.1:$PUERTO/salud: despliégala primero."

  # Tailscale puede quitar el prefijo montado (/webhooks) al reenviar o conservarlo; se prueba
  # primero con el destino que lo agrega de vuelta y, si la ruta no llega, con el otro.
  local destino
  for destino in "http://127.0.0.1:$PUERTO_WEBHOOKS/webhooks" "http://127.0.0.1:$PUERTO_WEBHOOKS"; do
    configurar "$destino"
    sleep 2
    if verificar_privacidad && verificar_rutas; then
      paso "Listo"
      info "Oficina (solo tus dispositivos con Tailscale): https://$HOST"
      info "Webhook de GitHub (público, validado con firma): https://$HOST:8443/webhooks/github"
      info "Funnel apunta a $destino."
      tailscale funnel status | sed 's/^/    /'
      exit 0
    fi
    info "Con el destino $destino la ruta no cuadra; probando el otro…"
  done
  # Deja solo la oficina en la tailnet, sin nada público.
  tailscale serve reset
  tailscale serve --bg --https=443 "http://127.0.0.1:$PUERTO" >/dev/null
  abortar "No se logró que :8443/webhooks/github llegue como /webhooks/github. Funnel quedó apagado; la oficina sigue solo en la tailnet."
}

main "$@"
