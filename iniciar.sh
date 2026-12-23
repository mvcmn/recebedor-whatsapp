#!/usr/bin/env bash
# Sobe o recebedor num container (nao precisa ter Node na maquina). Ctrl+C para parar.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
mkdir -p dados
rodar() {
  local cmd; cmd="$(printf ' %q' docker run --rm --init "$@")"
  if docker info >/dev/null 2>&1; then eval "$cmd"; else sg docker -c "$cmd"; fi
}
COMUM=(-u "$(id -u):$(id -g)" -e HOME=/tmp -e TZ=America/Sao_Paulo -v "$PWD:/app" -w /app)
[[ node_modules/.package-lock.json -nt package-lock.json ]] || rodar "${COMUM[@]}" node:22 npm ci --ignore-scripts --no-audit --no-fund
echo "Abra http://127.0.0.1:${PORTA:-3010} no navegador."
rodar -i --name recebedor-whatsapp --network host -e PORTA="${PORTA:-3010}" "${COMUM[@]}" node:22 node --disable-warning=ExperimentalWarning src/index.js
