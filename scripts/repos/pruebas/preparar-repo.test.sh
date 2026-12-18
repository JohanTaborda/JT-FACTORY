#!/usr/bin/env bash
# Pruebas de preparar-repo.sh sin GitHub: corren en el CI y en el PC (Git Bash).
# Cargan el script sin ejecutarlo y reemplazan gh por un doble que anota cada llamada.
#   bash scripts/repos/pruebas/preparar-repo.test.sh
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$AQUI/../preparar-repo.sh"
TMP="$(mktemp -d)"
export TMP   # el doble de gh guarda ahí las reglas que recibió
trap 'rm -rf "$TMP"' EXIT
fallos=0

bien() { printf 'ok    %s\n' "$1"; }
mal() { printf 'FALLA %s\n%s\n' "$1" "${2:-}" | sed '2,$s/^/      /'; fallos=$((fallos + 1)); }

# El doble de gh: responde según ADMIN (true/false), MAIN y DEVELOP (si/no) y PLAN (pro/gratis).
# shellcheck disable=SC2016
DOBLE='
gh() {
  printf "%s\n" "$*" >> "$LOG"
  case "$*" in
    "auth status") return 0 ;;
    "api repos/johan/app --jq .permissions.admin") [[ $ADMIN == ninguno ]] && return 1; echo "$ADMIN" ;;
    "api repos/johan/app/branches/main --jq .commit.sha") [[ $MAIN == si ]] && echo abc123 || return 1 ;;
    "api repos/johan/app/branches/develop --jq .name") [[ $DEVELOP == si ]] && echo develop || return 1 ;;
    "api -X POST repos/johan/app/git/refs -f ref=refs/heads/develop -f sha=abc123") return 0 ;;
    "api -X PUT repos/johan/app/branches/main/protection --input -"|"api -X PUT repos/johan/app/branches/develop/protection --input -")
      cat > "$TMP/reglas.json"
      if [[ $PLAN == gratis ]]; then echo "gh: Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)" >&2; return 1; fi ;;
    *) echo "llamada inesperada: $*" >&2; return 9 ;;
  esac
}'

# correr ADMIN MAIN DEVELOP PLAN [argumentos…]: corre el script con el doble; deja la salida en
# $salida, el código en $codigo y las llamadas a gh en $TMP/log.
correr() {
  local admin=$1 main=$2 develop=$3 plan=$4
  shift 4
  : > "$TMP/log"
  salida="$(ADMIN=$admin MAIN=$main DEVELOP=$develop PLAN=$plan LOG="$TMP/log" \
    bash -c "$DOBLE"'; source "$1"; shift; principal "$@"' _ "$SCRIPT" "$@" 2>&1)"
  codigo=$?
}
llamo() { grep -qxF -- "$1" "$TMP/log"; }

# 1. Sin develop: la crea desde main y pone las reglas en main y en develop.
correr true si no pro johan/app
if [[ $codigo -eq 0 && "$salida" == *"==> Listo"* ]] \
  && llamo "api -X POST repos/johan/app/git/refs -f ref=refs/heads/develop -f sha=abc123" \
  && llamo "api -X PUT repos/johan/app/branches/main/protection --input -" \
  && llamo "api -X PUT repos/johan/app/branches/develop/protection --input -"; then
  bien "sin develop: la crea desde main y protege las dos ramas"
else
  mal "sin develop (código $codigo)" "$salida"
fi

# 2. Las reglas: solo por pull request (sin aprobaciones obligatorias, Johan fusiona), sin force push ni borrado, también para administradores.
if grep -q '"required_approving_review_count":0' "$TMP/reglas.json" && grep -q '"allow_force_pushes":false' "$TMP/reglas.json" \
  && grep -q '"allow_deletions":false' "$TMP/reglas.json" && grep -q '"enforce_admins":true' "$TMP/reglas.json"; then
  bien "reglas: solo por PR, sin force push ni borrado, también para administradores"
else
  mal "reglas" "$(cat "$TMP/reglas.json")"
fi

# 3. Con develop: no la vuelve a crear (no se toca su historia).
correr true si si pro johan/app
if [[ $codigo -eq 0 ]] && ! grep -q "git/refs" "$TMP/log" && [[ "$salida" == *"develop ya existe"* ]]; then
  bien "develop ya existe: no se toca"
else
  mal "develop ya existe (código $codigo)" "$salida"
fi

# 4. Repositorio privado en el plan gratuito: develop queda, las reglas no; termina en INCOMPLETO (código 2) y lo explica.
correr true si no gratis johan/app
if [[ $codigo -eq 2 && "$salida" == *"INCOMPLETO"* && "$salida" == *"plan gratuito"* ]] && llamo "api -X POST repos/johan/app/git/refs -f ref=refs/heads/develop -f sha=abc123"; then
  bien "plan gratuito: develop queda y termina en INCOMPLETO"
else
  mal "plan gratuito (código $codigo)" "$salida"
fi

# 5. Sin main: no hace nada y dice cómo arreglarlo.
correr true no no pro johan/app
if [[ $codigo -ne 0 && "$salida" == *"ERROR:"*"main"* ]] && ! grep -q -- "-X" "$TMP/log"; then
  bien "sin main: ERROR sin cambiar nada"
else
  mal "sin main (código $codigo)" "$salida"
fi

# 6. Sin permisos de administración o sin acceso: ERROR sin cambiar nada.
for admin in false ninguno; do
  correr "$admin" si no pro johan/app
  if [[ $codigo -ne 0 && "$salida" == *"ERROR:"* ]] && ! grep -q -- "-X" "$TMP/log"; then
    bien "admin=$admin: ERROR sin cambiar nada"
  else
    mal "admin=$admin (código $codigo)" "$salida"
  fi
done

# 7. Argumentos: falta el repositorio o no es dueño/nombre.
for args in "" "app-sin-dueño" "johan/app otro/app"; do
  # shellcheck disable=SC2086
  correr true si no pro $args
  if [[ $codigo -ne 0 && "$salida" == *"ERROR:"* ]] && [[ ! -s "$TMP/log" ]]; then
    bien "argumentos «$args»: ERROR sin llamar a GitHub"
  else
    mal "argumentos «$args» (código $codigo)" "$salida"
  fi
done

# 8. --simular: muestra lo que haría sin cambiar nada en GitHub.
correr true si no pro johan/app --simular
if [[ $codigo -eq 0 && "$salida" == *"(simulado)"* && "$salida" == *"==> Listo"* ]] && ! grep -q -- "-X" "$TMP/log"; then
  bien "--simular: no cambia nada"
else
  mal "--simular (código $codigo)" "$salida"
fi

if ((fallos)); then
  printf '\n%s prueba(s) fallaron.\n' "$fallos"
  exit 1
fi
printf '\nTodas las pruebas pasaron.\n'
