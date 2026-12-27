#!/usr/bin/env bash
# Applique les migrations de db/migrations dans l'ordre lexical.
#
#   bash db/migrate.sh            # applique les migrations manquantes
#   bash db/migrate.sh --reset    # recrée le schéma puis applique tout
#   bash db/migrate.sh --fixtures # charge les données de test après migration
#
# Utilise psql si disponible (PG* / DATABASE_URL), sinon passe par le conteneur
# compose. Un fichier déjà appliqué est ignoré (table schema_migrations).
set -euo pipefail
cd "$(dirname "$0")/.."

if command -v psql >/dev/null 2>&1; then
  PSQL=(psql -v ON_ERROR_STOP=1 -X -q)
  if [[ -n ${DATABASE_URL:-} ]]; then
    PSQL+=(--dbname "$DATABASE_URL")
  elif [[ -z ${PGHOST:-} && -z ${PGDATABASE:-} && -z ${PGUSER:-} ]]; then
    export PGHOST=127.0.0.1 PGUSER="${POSTGRES_USER:-explorer}" PGDATABASE="${POSTGRES_DB:-explorer}"
    export PGPASSWORD="${POSTGRES_PASSWORD:-explorer}"
  fi
elif docker info >/dev/null 2>&1; then
  PSQL=(docker compose exec -T postgres psql -U "${POSTGRES_USER:-explorer}" -d "${POSTGRES_DB:-explorer}" -v ON_ERROR_STOP=1 -X -q)
else
  echo "migrate: ni psql ni docker disponibles" >&2
  exit 1
fi

if [ "${1:-}" = "--reset" ]; then
  "${PSQL[@]}" -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
  shift
fi

"${PSQL[@]}" -c 'CREATE TABLE IF NOT EXISTS schema_migrations (
  version    TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);'

for file in db/migrations/*.sql; do
  version="$(basename "$file")"
  if [ -n "$("${PSQL[@]}" -tAc "SELECT 1 FROM schema_migrations WHERE version = '$version'")" ]; then
    echo "skip  $version"
    continue
  fi
  echo "apply $version"
  { cat "$file"; echo "INSERT INTO schema_migrations(version) VALUES ('$version');"; } \
    | "${PSQL[@]}" --single-transaction -f -
done

echo "schéma à jour"
if [[ ${1:-} == --fixtures ]]; then
  "${PSQL[@]}" -f - < db/fixtures.sql
fi
