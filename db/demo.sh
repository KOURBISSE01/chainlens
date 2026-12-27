#!/usr/bin/env bash
# Anvil et PostgreSQL doivent déjà être disponibles. Ne jamais réinitialiser la base ici.
set -euo pipefail
cd "$(dirname "$0")/.."
export DATABASE_URL="${DATABASE_URL:-postgres://explorer:explorer@127.0.0.1:5432/explorer}"
export RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"

bash db/migrate.sh
# Vérifier l'identité du réseau et de la base avant toute transaction.
npm run indexer:once
npm run deploy -w @p33/contracts
npm run seed -w @p33/contracts
npm run indexer:once
if [[ ${1:-} == --once ]]; then exit 0; fi

pids=()
stop() {
  kill "${pids[@]}" 2>/dev/null || true
  wait || true
}
trap stop EXIT
trap 'exit 130' INT TERM
node --import tsx indexer/src/main.ts & pids+=("$!")
node --import tsx api/src/server.ts & pids+=("$!")
vite web & pids+=("$!")
wait -n
