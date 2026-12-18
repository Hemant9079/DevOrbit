#!/bin/sh
set -eu
password=$(cat /run/secrets/db_password)
case "$password" in
  *[!a-f0-9]*|'') echo "Expected a lowercase hexadecimal database password" >&2; exit 1 ;;
esac
[ "${#password}" -ge 64 ] || { echo "Database password too short" >&2; exit 1; }
export DATABASE_URL="postgresql://devorbit:$password@db:5432/$POSTGRES_DB"
exec "$@"
