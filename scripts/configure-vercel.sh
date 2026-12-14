#!/usr/bin/env bash
# Deja el proyecto de Vercel listo para el pipeline. Idempotente.
#  - lo crea si no existe
#  - desactiva la protección de despliegues (demo pública, el pipeline verifica cada URL)
#  - genera JWT_SECRET una sola vez (nadie lo ve: se crea aquí y va cifrado a Vercel)
# Requiere VERCEL_TOKEN. Uso: bash scripts/configure-vercel.sh <proyecto> [framework]
set -euo pipefail
P="$1"; FRAMEWORK="${2:-}"
API=https://api.vercel.com
H=(-H "Authorization: Bearer ${VERCEL_TOKEN}" -H "Content-Type: application/json")

code=$(curl -sS -o /tmp/p.json -w '%{http_code}' "${H[@]}" "$API/v9/projects/$P")
if [ "$code" = "404" ]; then
  echo "Creando proyecto $P"
  body=$(jq -nc --arg n "$P" --arg f "$FRAMEWORK" '{name:$n} + (if $f=="" then {} else {framework:$f} end)')
  curl -sSf "${H[@]}" -X POST "$API/v11/projects" -d "$body" > /tmp/p.json
elif [ "$code" != "200" ]; then
  echo "::error::Vercel respondió $code"; cat /tmp/p.json; exit 1
fi

curl -sSf "${H[@]}" -X PATCH "$API/v9/projects/$P" -d '{"ssoProtection":null}' > /dev/null
echo "Protección de despliegues: desactivada (demo pública)"

if [ "${NEEDS_JWT_SECRET:-false}" = "true" ]; then
  has=$(curl -sSf "${H[@]}" "$API/v10/projects/$P/env" | jq '[.envs[] | select(.key=="JWT_SECRET")] | length')
  if [ "$has" = "0" ]; then
    secret=$(openssl rand -hex 32)
    jq -nc --arg v "$secret" '{key:"JWT_SECRET", value:$v, type:"encrypted", target:["production","preview"]}' \
      | curl -sSf "${H[@]}" -X POST "$API/v10/projects/$P/env" -d @- > /dev/null
    echo "JWT_SECRET generado y guardado cifrado en Vercel"
  else
    echo "JWT_SECRET ya existe; no se toca"
  fi
fi
