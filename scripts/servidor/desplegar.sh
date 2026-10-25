#!/usr/bin/env bash
# Instala una versión de la fábrica en el servidor (sección "Despliegue de versiones").
#
# preparar-servidor.sh lo instala como /usr/local/bin/fabrica-desplegar. Lo corre johan como el
# usuario fabrica:
#   sudo -u fabrica -i fabrica-desplegar v0.10.0     # una versión publicada en main
#   sudo -u fabrica -i fabrica-desplegar             # la última versión publicada
#   sudo -u fabrica -i fabrica-desplegar --ref feature/fase-10-despliegue   # solo para pruebas
#
# Pasos:
#   1. Descarga el código con la llave de despliegue (solo lectura) en /opt/fabrica/app.
#   2. pnpm install --frozen-lockfile --prod=false (el servidor corre con tsx, que es de desarrollo),
#      compila la web y revisa los tipos del servidor. Si algo falla, el servicio sigue con la
#      versión anterior y el código vuelve a ella.
#   3. Detiene el servicio, respalda la base (antes de que la versión nueva la migre) y arranca.
#   4. Comprueba /salud. Si falla, vuelve al código anterior y restaura ese respaldo (solo en ese
#      caso), y deja escrito qué versión quedó y por qué.
# Todo queda en /opt/fabrica/despliegues.log.
set -euo pipefail

readonly REPO=git@github.com:JohanTaborda/JT-FACTORY.git
readonly APP=/opt/fabrica/app
readonly ENV_FABRICA=/opt/fabrica/config/.env
readonly RESPALDOS=/var/backups/fabrica/despliegues
readonly REGISTRO=/opt/fabrica/despliegues.log
readonly DESPLEGADA=/opt/fabrica/desplegada
readonly CERROJO=/opt/fabrica/.desplegar.lock
# Respaldos previos a un despliegue que se conservan.
readonly CONSERVAR=5
# Segundos que espera a que /salud responda con la versión nueva.
readonly ESPERA_SALUD=90

# NODE_ENV=production solo lo pone systemd: aquí se instalan también las dependencias de desarrollo.
unset NODE_ENV
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export HUSKY=0

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
abortar() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
registrar() {
  local linea
  linea="$(date '+%Y-%m-%d %H:%M:%S') | $*"
  printf '%s\n' "$linea" >> "$REGISTRO"
  printf '\n%s\n' "$linea"
}

# valor_env <NOMBRE> <por defecto>: lee solo esa variable del .env (nunca las demás).
valor_env() {
  local valor=""
  if [[ -r "$ENV_FABRICA" ]]; then
    valor="$(sed -nE "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENV_FABRICA" | tail -n 1)"
    valor="${valor%\"}"; valor="${valor#\"}"; valor="${valor%\'}"; valor="${valor#\'}"
  fi
  printf '%s' "${valor:-$2}"
}

servicio() { sudo -n /usr/bin/systemctl "$1" fabrica; }

uso() {
  cat <<'USO'
Uso: fabrica-desplegar [vX.Y.Z | --ref <rama>]
  vX.Y.Z        Instala esa versión publicada en main.
  (sin nada)    Instala la última versión publicada.
  --ref <rama>  Instala la punta de una rama (solo para pruebas).
USO
}

descargar() {
  paso "Descargando el código"
  if [[ ! -d "$APP/.git" ]]; then
    git clone --quiet --no-checkout "$REPO" "$APP"
  fi
  git -C "$APP" fetch --quiet --prune --prune-tags --tags --force origin
}

# resolver <modo> <valor>: deja en OBJETIVO el commit y en NOMBRE cómo se llama (etiqueta o rama).
resolver() {
  case "$1" in
    ultima)
      NOMBRE="$(git -C "$APP" tag -l 'v[0-9]*' --sort=-v:refname | sed -n 1p)" || true
      [[ -n "$NOMBRE" ]] || abortar "No hay versiones publicadas (etiquetas vX.Y.Z)."
      OBJETIVO="$(git -C "$APP" rev-parse --verify --quiet "refs/tags/$NOMBRE^{commit}")" || abortar "No pude leer la versión $NOMBRE." ;;
    etiqueta)
      NOMBRE="$2"
      OBJETIVO="$(git -C "$APP" rev-parse --verify --quiet "refs/tags/$NOMBRE^{commit}")" || abortar "No existe la versión $NOMBRE." ;;
    rama)
      NOMBRE="$2"
      OBJETIVO="$(git -C "$APP" rev-parse --verify --quiet "refs/remotes/origin/$NOMBRE^{commit}")" || abortar "No existe la rama $NOMBRE en GitHub." ;;
  esac
}

# preparar_codigo <commit>: deja el código en ese commit, instalado, compilado y revisado.
# Cada paso devuelve error explícito (set -e no aplica dentro de un "if" o un "||").
preparar_codigo() {
  git -C "$APP" checkout --quiet --force --detach "$1" || return 1
  # Quita archivos sin seguimiento; conserva los ignorados (node_modules) para instalar más rápido.
  git -C "$APP" clean -fdq || return 1
  (cd "$APP" && pnpm install --frozen-lockfile --prod=false) || return 1
  (cd "$APP" && pnpm --filter web build) || return 1
  (cd "$APP" && pnpm --filter server typecheck) || return 1
}

version_del_codigo() { jq -r .version "$APP/apps/server/package.json"; }

# esperar_salud <versión>: espera a que /salud diga que está bien y con esa versión.
esperar_salud() {
  local fin=$((SECONDS + ESPERA_SALUD)) respuesta
  while (( SECONDS < fin )); do
    if respuesta="$(curl -fsS --max-time 3 "http://127.0.0.1:$PUERTO/salud" 2>/dev/null)" \
      && [[ "$(jq -r '"\(.estado) \(.version)"' <<<"$respuesta" 2>/dev/null)" == "ok $1" ]]; then
      return 0
    fi
    sleep 2
  done
  return 1
}

respaldar_base() {
  RESPALDO=""
  if [[ ! -f "$BASE_DATOS" ]]; then
    info "Todavía no hay base (primer despliegue): nada que respaldar."
    return 0
  fi
  RESPALDO="$RESPALDOS/predespliegue-$(date +%Y%m%d-%H%M%S)-${NOMBRE//\//-}.db"
  # Con el servicio detenido, una copia con la API de respaldo de SQLite, revisada.
  sqlite3 "$BASE_DATOS" ".backup '$RESPALDO'" || return 1
  [[ "$(sqlite3 "$RESPALDO" 'PRAGMA integrity_check;')" == ok ]] || return 1
  info "Base respaldada en $RESPALDO."
  # Solo los últimos respaldos previos a un despliegue.
  find "$RESPALDOS" -maxdepth 1 -name 'predespliegue-*.db' -printf '%f\n' | sort -r | tail -n +$((CONSERVAR + 1)) \
    | while IFS= read -r viejo; do rm -f -- "${RESPALDOS:?}/$viejo"; done
}

restaurar_base() {
  rm -f -- "$BASE_DATOS-wal" "$BASE_DATOS-shm"
  if [[ -n "$RESPALDO" ]]; then
    cp -- "$RESPALDO" "$BASE_DATOS.restaurando"
    mv -- "$BASE_DATOS.restaurando" "$BASE_DATOS"
    info "Base restaurada desde $RESPALDO."
  elif [[ -f "$BASE_DATOS" ]]; then
    # Primer despliegue: la base la creó la versión que falló; se aparta para empezar limpio.
    mv -- "$BASE_DATOS" "$BASE_DATOS.fallida-$(date +%Y%m%d-%H%M%S)"
    info "La base que creó la versión fallida quedó aparte."
  fi
}

main() {
  [[ "$(id -un)" == fabrica ]] || abortar "Ejecútalo como fabrica: sudo -u fabrica -i fabrica-desplegar $*"
  local modo=ultima valor=""
  case "${1:-}" in
    '') ;;
    -h|--help) uso; exit 0 ;;
    --ref)
      [[ "${2:-}" =~ ^[A-Za-z0-9._/-]+$ ]] || { uso; abortar "Falta el nombre de la rama."; }
      modo=rama; valor="$2" ;;
    v*)
      [[ "$1" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { uso; abortar "La versión debe tener la forma vX.Y.Z."; }
      modo=etiqueta; valor="$1" ;;
    *) uso; abortar "Argumento no reconocido: $1" ;;
  esac

  exec 9>"$CERROJO"
  flock -n 9 || abortar "Ya hay un despliegue en curso."

  PUERTO="$(valor_env PORT 8787)"
  BASE_DATOS="$(valor_env DATABASE_PATH /opt/fabrica/datos/fabrica.db)"
  [[ -r "$ENV_FABRICA" ]] || abortar "Falta $ENV_FABRICA (LEEME.md, paso 6)."
  install -d -m 750 "$RESPALDOS"

  descargar
  resolver "$modo" "$valor"
  local corto previo="" previo_nombre="" previo_version=""
  corto="$(git -C "$APP" rev-parse --short "$OBJETIVO")"
  if [[ -s "$DESPLEGADA" ]]; then
    read -r previo previo_nombre previo_version < "$DESPLEGADA"
  fi
  info "Versión nueva: $NOMBRE ($corto). Anterior: ${previo_nombre:-ninguna}${previo_version:+ ($previo_version)}."

  # Antes de migrar algo falló: el código vuelve a la versión anterior y la base no se toca.
  volver_sin_tocar_la_base() {
    if [[ -z "$previo" ]]; then
      registrar "$NOMBRE ($corto) | $1 | primer despliegue: no hay versión anterior; la base no se tocó"
      exit 1
    fi
    info "Devolviendo el código a $previo_nombre…"
    if ! preparar_codigo "$previo"; then
      registrar "$NOMBRE ($corto) | $1 | ERROR: tampoco se pudo reconstruir $previo_nombre. Revisa el servidor."
      exit 2
    fi
    servicio start
    if esperar_salud "$previo_version"; then
      registrar "$NOMBRE ($corto) | $1 | sigue $previo_nombre ($previo_version); la base no se tocó"
      exit 1
    fi
    registrar "$NOMBRE ($corto) | $1 | ERROR: $previo_nombre no responde /salud. Revisa: sudo journalctl -u fabrica -n 100"
    exit 2
  }

  paso "Instalando, compilando y revisando tipos"
  preparar_codigo "$OBJETIVO" || volver_sin_tocar_la_base "no compiló"
  local version
  version="$(version_del_codigo)" || volver_sin_tocar_la_base "no se pudo leer la versión del código"

  paso "Reiniciando con la versión nueva"
  servicio stop
  respaldar_base || volver_sin_tocar_la_base "falló el respaldo previo de la base"
  servicio start
  if esperar_salud "$version"; then
    printf '%s %s %s\n' "$OBJETIVO" "$NOMBRE" "$version" > "$DESPLEGADA"
    registrar "$NOMBRE ($corto) | ok | /salud responde la versión $version"
    exit 0
  fi

  # /salud falló: vuelve a la versión anterior con la base de antes de migrar.
  paso "/salud no respondió bien en ${ESPERA_SALUD} s: volviendo atrás"
  servicio stop
  if [[ -z "$previo" ]]; then
    restaurar_base
    registrar "$NOMBRE ($corto) | /salud falló | primer despliegue: el servicio queda detenido. Revisa: sudo journalctl -u fabrica -n 100"
    exit 1
  fi
  if ! preparar_codigo "$previo"; then
    registrar "$NOMBRE ($corto) | /salud falló | ERROR: no se pudo reconstruir $previo_nombre; el servicio queda detenido y la base sin restaurar"
    exit 2
  fi
  restaurar_base
  servicio start
  if esperar_salud "$previo_version"; then
    registrar "$NOMBRE ($corto) | /salud falló | queda $previo_nombre ($previo_version) con la base restaurada${RESPALDO:+ desde $RESPALDO}"
    exit 1
  fi
  registrar "$NOMBRE ($corto) | /salud falló | ERROR: $previo_nombre tampoco responde /salud tras restaurar. Revisa: sudo journalctl -u fabrica -n 100"
  exit 2
}

main "$@"
