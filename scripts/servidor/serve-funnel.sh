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
# Después lo comprueba, siempre y sea cual sea la forma del prefijo que funcione:
#   1. Que la oficina no está en Funnel (tailscale serve status --json).
#   2. Que :8443/, :8443/api/…, /salud, /login y el resto responden 404, dentro de la tailnet y
#      desde fuera (por la entrada pública de Funnel, como llegaría cualquiera desde internet).
#   3. Que la oficina (443) no responde desde fuera.
#   4. Que :8443/webhooks/github llega al servidor como /webhooks/github, sin perder ni duplicar
#      el prefijo.
# Si la oficina quedara pública, apaga Funnel y se detiene. Se puede repetir.
set -euo pipefail

readonly ENV_FABRICA=/opt/fabrica/config/.env
# Rutas que nunca deben responder en el puerto público (solo existe /webhooks/github).
readonly RUTAS_CERRADAS=(/ /index.html /salud /login /api/salud /api/estado /api/login /api/ws /api/webhooks/github /webhooks/sentry)
# Intentos para encontrar la entrada pública de Funnel (el DNS público puede tardar unos minutos).
readonly INTENTOS_DNS=12
readonly ESPERA_DNS=20

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
abortar() { printf '\nERROR: %s\n' "$*" >&2; exit "${2:-1}"; }

# valor_env <NOMBRE> <por defecto>: lee solo esa variable del .env (nunca las demás).
valor_env() {
  local valor=""
  if [[ -r "$ENV_FABRICA" ]]; then
    valor="$(sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENV_FABRICA" | tail -n 1)"
    valor="${valor%\"}"; valor="${valor#\"}"; valor="${valor%\'}"; valor="${valor#\'}"
  fi
  printf '%s' "${valor:-$2}"
}

# pedir <método> <puerto> <ruta> <ip>: código HTTP (000 si no conecta); el cuerpo queda en $CUERPO.
# Con la IP de Tailscale entra por la tailnet; con la IP pública de Funnel, como desde internet.
pedir() {
  local cuerpo=() codigo
  [[ "$1" == POST ]] && cuerpo=(-H 'content-type: application/json' --data-binary '{}')
  : > "$CUERPO"
  # Sin conexión, curl ya escribe 000 y termina con error: no se agrega otro.
  codigo="$(curl -sS -o "$CUERPO" -w '%{http_code}' --max-time 10 -X "$1" "${cuerpo[@]}" \
    --resolve "$HOST:$2:$4" "https://$HOST:$2$3" 2>/dev/null)" || true
  printf '%s' "${codigo:-000}"
}

configurar() {
  paso "Configurando Serve (oficina, solo tailnet) y Funnel (solo /webhooks → $1)"
  # Se parte de cero para que repetir el script deje siempre lo mismo.
  tailscale serve reset
  tailscale serve --bg --https=443 "http://127.0.0.1:$PUERTO" >/dev/null
  tailscale funnel --bg --https=8443 --set-path=/webhooks "$1"
  sleep 2
}

# Deja solo la oficina en la tailnet, sin nada público.
apagar_funnel() {
  tailscale serve reset
  tailscale serve --bg --https=443 "http://127.0.0.1:$PUERTO" >/dev/null
}

# Si la oficina quedó pública, no se sigue: Funnel se apaga y el script se detiene.
oficina_publica() {
  apagar_funnel
  abortar "$1 Funnel quedó apagado; la oficina sigue solo en la tailnet."
}

# 1. La oficina nunca en Funnel; en 8443 solo /webhooks.
verificar_configuracion() {
  paso "Revisando la configuración de Tailscale"
  jq -e --arg h "$HOST" '
    ((.AllowFunnel // {}) | to_entries | map(select(.value)) | map(.key)) == [$h + ":8443"]
    and ((.Web[$h + ":8443"].Handlers // {}) | keys) == ["/webhooks"]
    and ((.Web[$h + ":443"].Handlers // {}) | keys) == ["/"]
  ' <<<"$(tailscale serve status --json)" >/dev/null || { tailscale serve status; oficina_publica "La configuración no es la esperada."; }
  info "Funnel solo en $HOST:8443/webhooks; la oficina (443) es solo de la tailnet."
}

# 2. Nada de la oficina responde en 8443. verificar_cerrado <ip> <por dónde>
verificar_cerrado() {
  paso "Comprobando que la oficina no responde en el puerto público ($2)"
  local ruta codigo
  for ruta in "${RUTAS_CERRADAS[@]}"; do
    codigo="$(pedir GET 8443 "$ruta" "$1")"
    # 000 es que no conectó: no publica nada, pero tampoco deja comprobarlo.
    [[ "$codigo" != 000 ]] || abortar "No se pudo conectar a :8443$ruta ($2). Vuelve a correr este script en unos minutos." 3
    [[ "$codigo" == 404 ]] || oficina_publica ":8443$ruta respondió $codigo ($2); debía ser 404."
    info ":8443$ruta → 404"
  done
}

# 4. :8443/webhooks/github llega al servidor de webhooks. verificar_webhook <ip> <por dónde>
verificar_webhook() {
  local codigo
  codigo="$(pedir POST 8443 /webhooks/github "$1")"
  # Sin firma, el servidor responde 401 «Firma inválida» (o 503 si falta GITHUB_WEBHOOK_SECRET):
  # cualquiera de los dos prueba que llegó a /webhooks/github. Un 404 es que el prefijo se perdió o se duplicó.
  if [[ "$codigo" == 401 ]] && grep -q 'Firma inválida' "$CUERPO"; then
    info ":8443/webhooks/github → llega al servidor ($2; 401 sin firma, como debe ser)."
  elif [[ "$codigo" == 503 ]] && grep -q 'GITHUB_WEBHOOK_SECRET' "$CUERPO"; then
    info ":8443/webhooks/github → llega al servidor ($2; 503: falta GITHUB_WEBHOOK_SECRET en el .env)."
  else
    info ":8443/webhooks/github → $codigo ($2) $(cat "$CUERPO")"
    return 1
  fi
}

# La dirección pública de Funnel para el nombre del servidor, según un DNS público (no MagicDNS).
ip_publica() {
  curl -fsS --max-time 10 -H 'accept: application/dns-json' "https://cloudflare-dns.com/dns-query?name=$HOST&type=A" 2>/dev/null \
    | jq -r '[.Answer[]? | select(.type == 1) | .data] | first // empty' 2>/dev/null || true
}

# 2, 3 y 4 desde fuera de la tailnet, por la entrada pública de Funnel.
verificar_desde_fuera() {
  paso "Comprobando desde fuera de la tailnet (la entrada pública de Funnel)"
  local ip="" intento codigo
  for ((intento = 1; intento <= INTENTOS_DNS; intento++)); do
    ip="$(ip_publica)"
    [[ -n "$ip" ]] && break
    info "El DNS público todavía no publica $HOST (intento $intento de $INTENTOS_DNS); espero ${ESPERA_DNS} s…"
    sleep "$ESPERA_DNS"
  done
  [[ -n "$ip" ]] || abortar "No pude comprobar desde fuera: el DNS público aún no publica $HOST. Funnel quedó configurado y comprobado dentro de la tailnet; vuelve a correr este script en unos minutos o haz la prueba del celular sin Tailscale (LEEME.md, paso 10)." 3
  info "Entrada pública de Funnel: $ip."
  verificar_cerrado "$ip" "desde internet"
  codigo="$(pedir GET 443 /salud "$ip")"
  [[ "$codigo" != 200 ]] || oficina_publica "La oficina (443) respondió 200 desde internet."
  info "https://$HOST (oficina) → no responde desde internet ($codigo)."
  verificar_webhook "$ip" "desde internet" \
    || abortar "Desde internet :8443/webhooks/github no llega al servidor, aunque dentro de la tailnet sí. Revisa en el panel de Tailscale que Funnel esté permitido para jt-factory."
}

main() {
  [[ $EUID -eq 0 ]] || abortar "Ejecútalo con sudo."
  local estado
  estado="$(tailscale status --json 2>/dev/null)" || abortar "Tailscale no responde."
  [[ "$(jq -r .BackendState <<<"$estado")" == Running ]] || abortar "Tailscale no está conectado (LEEME.md, paso 3)."
  HOST="$(jq -r '.Self.DNSName | rtrimstr(".")' <<<"$estado")" || abortar "No pude leer el nombre del servidor en Tailscale."
  IP_TAILSCALE="$(tailscale ip -4 | sed -n 1p)" || abortar "No pude leer la IP de Tailscale del servidor."
  PUERTO="$(valor_env PORT 8787)"
  PUERTO_WEBHOOKS="$(valor_env PUERTO_WEBHOOKS 3001)"
  CUERPO="$(mktemp)"
  trap 'rm -f "$CUERPO"' EXIT
  info "Servidor: $HOST ($IP_TAILSCALE). Oficina en 127.0.0.1:$PUERTO, webhooks en 127.0.0.1:$PUERTO_WEBHOOKS."
  curl -fsS --max-time 5 "http://127.0.0.1:$PUERTO/salud" >/dev/null || abortar "La fábrica no responde en 127.0.0.1:$PUERTO/salud: despliégala primero."

  # Tailscale puede quitar el prefijo montado (/webhooks) al reenviar o conservarlo: se prueba
  # primero con el destino que lo agrega de vuelta y, si la ruta no llega, con el otro. Con
  # cualquiera de los dos, la configuración y las rutas cerradas se comprueban siempre.
  local destino elegido=""
  for destino in "http://127.0.0.1:$PUERTO_WEBHOOKS/webhooks" "http://127.0.0.1:$PUERTO_WEBHOOKS"; do
    configurar "$destino"
    verificar_configuracion
    verificar_cerrado "$IP_TAILSCALE" "dentro de la tailnet"
    paso "Comprobando que el webhook llega como /webhooks/github"
    if verificar_webhook "$IP_TAILSCALE" "dentro de la tailnet"; then
      elegido="$destino"
      break
    fi
    info "Con el destino $destino la ruta no cuadra; probando el otro…"
  done
  if [[ -z "$elegido" ]]; then
    apagar_funnel
    abortar "No se logró que :8443/webhooks/github llegue como /webhooks/github. Funnel quedó apagado; la oficina sigue solo en la tailnet."
  fi

  local codigo
  codigo="$(pedir GET 443 /salud "$IP_TAILSCALE")"
  [[ "$codigo" == 200 ]] || abortar "https://$HOST/salud respondió $codigo dentro de la tailnet (debía ser 200)."
  info "https://$HOST/salud → 200 (la oficina responde dentro de la tailnet)."

  verificar_desde_fuera

  paso "Listo"
  info "Oficina (solo tus dispositivos con Tailscale): https://$HOST"
  info "Webhook de GitHub (público, validado con firma): https://$HOST:8443/webhooks/github"
  info "Funnel apunta a $elegido."
  tailscale funnel status | sed 's/^/    /'
}

# Solo corre si se ejecuta; las pruebas lo cargan con source para usar sus funciones.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  main "$@"
fi
