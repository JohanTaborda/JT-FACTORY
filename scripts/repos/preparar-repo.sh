#!/usr/bin/env bash
# Prepara un repositorio de GitHub para la fábrica (Gitflow): crea develop desde main y pone las
# reglas de main y develop (solo por pull request, sin force push ni borrado, también para los
# administradores). Lo corre Johan desde su PC con su propia sesión de gh, que sí es
# administradora del repositorio; la fábrica no tiene ese permiso ni lo pide.
#
# Antes: crea el repositorio en GitHub con un README (así existe main) y ten gh con sesión
# (gh auth login). Desde la raíz de JT Factory, en Git Bash:
#   bash scripts/repos/preparar-repo.sh JohanTaborda/mi-app
#   bash scripts/repos/preparar-repo.sh JohanTaborda/mi-app --simular   # muestra qué haría
#
# Termina en "==> Listo", en "INCOMPLETO" (código 2: develop quedó, pero GitHub no dejó poner las
# reglas, por ejemplo en un repositorio privado con el plan gratuito) o en "ERROR:".
# Sin webhook: con la fábrica en el PC, GitHub se consulta cada 5 minutos.
set -euo pipefail

# Solo por pull request (sin aprobaciones obligatorias: Johan fusiona sus propios PRs), sin force
# push ni borrado, y también para los administradores.
readonly REGLAS='{"required_status_checks":null,"enforce_admins":true,"required_pull_request_reviews":{"required_approving_review_count":0,"dismiss_stale_reviews":false,"require_code_owner_reviews":false},"restrictions":null,"allow_force_pushes":false,"allow_deletions":false}'
SIMULAR=0

paso() { printf '\n==> %s\n' "$*"; }
info() { printf '    %s\n' "$*"; }
abortar() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# En Git Bash, gh suele estar instalado en Program Files sin estar en el PATH.
if ! command -v gh >/dev/null 2>&1 && [[ -x "/c/Program Files/GitHub CLI/gh.exe" ]]; then
  gh() { "/c/Program Files/GitHub CLI/gh.exe" "$@"; }
fi

ayuda() { sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; }

# proteger <repo> <rama>: 0 si quedaron las reglas, 2 si el plan de GitHub no lo permite, 1 si otro error.
proteger() {
  local salida
  if ((SIMULAR)); then
    info "(simulado) gh api -X PUT repos/$1/branches/$2/protection"
    return 0
  fi
  if salida="$(printf '%s' "$REGLAS" | gh api -X PUT "repos/$1/branches/$2/protection" --input - 2>&1)"; then
    return 0
  fi
  if [[ "$salida" == *"Upgrade to GitHub Pro"* || "$salida" == *"HTTP 403"* ]]; then
    info "$2: GitHub no deja poner reglas de rama ($salida)."
    return 2
  fi
  info "$2: $salida"
  return 1
}

principal() {
  trap 'printf "\nERROR: falló la línea %s: %s\n" "$LINENO" "$BASH_COMMAND" >&2' ERR
  local repo="" arg
  for arg in "$@"; do
    case "$arg" in
      --simular) SIMULAR=1 ;;
      -h | --help) ayuda; return 0 ;;
      -*) abortar "Opción desconocida: $arg" ;;
      *) [[ -z "$repo" ]] || abortar "Solo un repositorio a la vez."; repo="$arg" ;;
    esac
  done
  [[ -n "$repo" ]] || abortar "Falta el repositorio: bash scripts/repos/preparar-repo.sh dueño/nombre"
  [[ "$repo" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]] || abortar "«$repo» no es dueño/nombre (por ejemplo, JohanTaborda/mi-app)."

  paso "Revisando gh y el repositorio $repo"
  command -v gh >/dev/null 2>&1 || abortar "No encuentro gh (GitHub CLI). Instálalo y corre gh auth login."
  gh auth status >/dev/null 2>&1 || abortar "gh no tiene sesión. Corre gh auth login y vuelve a intentar."
  local admin sha_main
  admin="$(gh api "repos/$repo" --jq .permissions.admin 2>/dev/null)" \
    || abortar "No encuentro $repo, o tu sesión de gh no lo ve. Créalo en GitHub con un README."
  [[ "$admin" == true ]] || abortar "Tu sesión de gh no es administradora de $repo, y las reglas de las ramas lo exigen."
  sha_main="$(gh api "repos/$repo/branches/main" --jq .commit.sha 2>/dev/null)" \
    || abortar "$repo no tiene la rama main. Créalo con un README (o agrégale uno) para que exista."
  info "main existe y tu sesión es administradora."

  paso "Rama develop"
  if gh api "repos/$repo/branches/develop" --jq .name >/dev/null 2>&1; then
    info "develop ya existe: no se toca."
  elif ((SIMULAR)); then
    info "(simulado) gh api -X POST repos/$repo/git/refs (develop desde main, ${sha_main:0:7})"
  else
    gh api -X POST "repos/$repo/git/refs" -f ref=refs/heads/develop -f sha="$sha_main" >/dev/null \
      || abortar "GitHub no dejó crear develop en $repo."
    info "develop creada desde main (${sha_main:0:7})."
  fi

  paso "Reglas de main y develop"
  local rama sin_reglas=0 r
  for rama in main develop; do
    r=0
    proteger "$repo" "$rama" || r=$?
    case "$r" in
      0) ((SIMULAR)) || info "$rama: solo por pull request, sin force push ni borrado." ;;
      2) sin_reglas=1 ;;
      *) abortar "GitHub no dejó poner las reglas de $rama en $repo." ;;
    esac
  done

  paso "Lo que falta, a mano"
  info "1. Da acceso a $repo a los dos tokens de la fábrica (el de lectura y el de los agentes):"
  info "   GitHub → Settings → Developer settings → Fine-grained tokens → Repository access."
  info "2. Agrega $repo a GITHUB_REPOS en apps/server/.env y reinicia la fábrica."
  if ((sin_reglas)); then
    printf '\nINCOMPLETO: develop está lista, pero GitHub no deja poner reglas de rama en un repositorio privado con el plan gratuito. La fábrica funciona igual (los agentes solo trabajan por PR); para tener las reglas, hace falta GitHub Pro o que el repositorio sea público.\n'
    exit 2
  fi
  if ((SIMULAR)); then
    printf '\n==> Listo (simulado: no se cambió nada en GitHub)\n'
  else
    printf '\n==> Listo\n'
  fi
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  principal "$@"
fi
