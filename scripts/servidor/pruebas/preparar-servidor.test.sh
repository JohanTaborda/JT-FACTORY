#!/usr/bin/env bash
# Pruebas de preparar-servidor.sh que no necesitan un servidor: corren en el CI y en el PC (Git Bash).
# Cargan el script sin ejecutarlo (sus funciones, con su mismo set -Eeuo pipefail).
#   bash scripts/servidor/pruebas/preparar-servidor.test.sh
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$AQUI/../preparar-servidor.sh"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fallos=0

bien() { printf 'ok    %s\n' "$1"; }
mal() { printf 'FALLA %s\n%s\n' "$1" "${2:-}" | sed '2,$s/^/      /'; fallos=$((fallos + 1)); }
# en_script <código bash>: lo corre en un bash aparte con preparar-servidor.sh cargado.
en_script() { bash -c "source \"\$1\"; $1" _ "$SCRIPT"; }

# La llave ed25519 de GitHub, como la publica https://api.github.com/meta.
readonly LLAVE='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl'
cat > "$TMP/meta.json" <<JSON
{"verifiable_password_authentication":false,"ssh_keys":["$LLAVE","ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBEmKSENjQEezOmxkZMy7opKgwFB9nkt5YRrYMjNuG5N87uRgg6CLrbo5wAdT/y6v0mKV0U2w0WZ2YB/++Tpockg=","ssh-rsa AAAAB3NzaC1yc2E="]}
JSON
printf '{"ssh_keys":["ssh-rsa AAAAB3NzaC1yc2E="]}\n' > "$TMP/sin-ed25519.json"
: > "$TMP/vacio"
ssh-keygen -q -t ed25519 -N '' -f "$TMP/otra" >/dev/null
printf '{"ssh_keys":["%s"]}\n' "$(cut -d' ' -f1,2 "$TMP/otra.pub")" > "$TMP/otra.json"

# 1. known_hosts de GitHub para github.com y ssh.github.com:443, con la huella publicada.
salida="$(en_script "known_hosts_github '$TMP/meta.json' '$TMP/kh' && cat '$TMP/kh' && huella_de '$TMP/kh'" 2>&1)"
esperado="github.com $LLAVE
[ssh.github.com]:443 $LLAVE
SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU"
if [[ "$salida" == "$esperado" ]]; then
  bien "known_hosts de GitHub (22 y 443) con la huella publicada"
else
  mal "known_hosts de GitHub" "$salida"
fi

# 2. La causa del corte silencioso: una huella vacía no puede cortar el script sin mensaje.
salida="$(en_script "instalar_trampas; h=\"\$(huella_de '$TMP/vacio')\"; echo \"sigue:[\$h]\"; TERMINADO=1" 2>&1)"
if [[ "$salida" == "sigue:[]" ]]; then
  bien "huella_de con un archivo vacío no corta el script ni da un ERROR falso"
else
  mal "huella_de con un archivo vacío" "$salida"
fi

# 3. Sin llave ed25519 en la respuesta de GitHub: error claro, código distinto de 0.
salida="$(en_script "known_hosts_github '$TMP/sin-ed25519.json' '$TMP/kh2'; echo nunca" 2>&1)"; codigo=$?
if [[ $codigo -ne 0 && "$salida" == *"ERROR: GitHub no publicó su llave ed25519"* && "$salida" != *nunca* ]]; then
  bien "sin llave ed25519: ERROR y se detiene"
else
  mal "sin llave ed25519 (código $codigo)" "$salida"
fi

# 4. Una llave que no es la de GitHub: error claro, código distinto de 0 y sin known_hosts.
salida="$(en_script "known_hosts_github '$TMP/otra.json' '$TMP/kh3'; echo nunca" 2>&1)"; codigo=$?
if [[ $codigo -ne 0 && "$salida" == *"no es la publicada por GitHub"* && ! -e "$TMP/kh3" ]]; then
  bien "llave ajena: ERROR, se detiene y no deja known_hosts"
else
  mal "llave ajena (código $codigo)" "$salida"
fi

# 5. Cualquier comando que falle avisa en qué línea y que el script no llegó al final.
salida="$(en_script "instalar_trampas; false; echo nunca" 2>&1)"; codigo=$?
if [[ $codigo -ne 0 && "$salida" == *'ERROR: falló «false»'* && "$salida" == *"INCOMPLETO"* && "$salida" != *nunca* ]]; then
  bien "trap ERR: dice qué falló y que no llegó al final"
else
  mal "trap ERR (código $codigo)" "$salida"
fi

# 6. Un corte por abortar también avisa que no llegó al final.
salida="$(en_script "instalar_trampas; abortar 'prueba'" 2>&1)"; codigo=$?
if [[ $codigo -eq 1 && "$salida" == *"ERROR: prueba"* && "$salida" == *"INCOMPLETO"* ]]; then
  bien "abortar: avisa que no llegó al final"
else
  mal "abortar (código $codigo)" "$salida"
fi

# 7. Si termina, lo dice; y el final del script lo marca con «Listo: servidor preparado».
salida="$(en_script "instalar_trampas; terminar" 2>&1)"; codigo=$?
if [[ $codigo -eq 0 && "$salida" == *"==> Listo: servidor preparado"* && "$salida" != *INCOMPLETO* ]]; then
  bien "al terminar: «Listo: servidor preparado», sin aviso de incompleto"
else
  mal "al terminar (código $codigo)" "$salida"
fi

if ((fallos)); then
  printf '\n%s prueba(s) fallaron.\n' "$fallos"
  exit 1
fi
printf '\nTodas las pruebas pasaron.\n'
