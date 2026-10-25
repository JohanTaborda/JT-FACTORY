#!/usr/bin/env bash
# Pruebas de serve-funnel.sh que no necesitan Tailscale: corren en el CI y en el PC (Git Bash).
# Cargan el script sin ejecutarlo y reemplazan curl por un doble.
#   bash scripts/servidor/pruebas/serve-funnel.test.sh
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$AQUI/../serve-funnel.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fallos=0

bien() { printf 'ok    %s\n' "$1"; }
mal() { printf 'FALLA %s\n%s\n' "$1" "${2:-}" | sed '2,$s/^/      /'; fallos=$((fallos + 1)); }
# en_script <código bash>: lo corre en un bash aparte con serve-funnel.sh cargado.
en_script() { bash -c "source \"\$1\"; HOST=jt-factory.ejemplo.ts.net; CUERPO='$TMP/cuerpo'; $1" _ "$SCRIPT"; }

# curl como lo hace sin conexión: escribe 000 (el -w) y termina con error.
SIN_CONEXION='curl() { printf 000; return 7; }'
# curl con respuesta: escribe el código y termina bien.
CON_404='curl() { printf 404; }'

# 1. Sin conexión, pedir da 000 una sola vez (no 000000).
salida="$(en_script "$SIN_CONEXION; pedir GET 8443 / 127.0.0.1" 2>&1)"
if [[ "$salida" == 000 ]]; then
  bien "pedir sin conexión: 000"
else
  mal "pedir sin conexión" "[$salida]"
fi

# 2. Con respuesta, pedir da el código tal cual.
salida="$(en_script "$CON_404; pedir GET 8443 / 127.0.0.1" 2>&1)"
if [[ "$salida" == 404 ]]; then
  bien "pedir con respuesta: el código HTTP"
else
  mal "pedir con respuesta" "[$salida]"
fi

# 3. Si curl no escribe nada, pedir da 000.
salida="$(en_script "curl() { return 6; }; pedir GET 8443 / 127.0.0.1" 2>&1)"
if [[ "$salida" == 000 ]]; then
  bien "pedir sin salida de curl: 000"
else
  mal "pedir sin salida de curl" "[$salida]"
fi

# 4. Sin conexión en el 8443 no es una fuga: avisa que no pudo conectar (código 3) y no apaga Funnel.
salida="$(en_script "$SIN_CONEXION; apagar_funnel() { echo FUNNEL-APAGADO; }; verificar_cerrado 127.0.0.1 prueba" 2>&1)"; codigo=$?
if [[ $codigo -eq 3 && "$salida" == *"No se pudo conectar a :8443/"* && "$salida" != *FUNNEL-APAGADO* ]]; then
  bien "8443 sin conexión: aviso de conexión (código 3), sin falsa alarma"
else
  mal "8443 sin conexión (código $codigo)" "$salida"
fi

if ((fallos)); then
  printf '\n%s prueba(s) fallaron.\n' "$fallos"
  exit 1
fi
printf '\nTodas las pruebas pasaron.\n'
