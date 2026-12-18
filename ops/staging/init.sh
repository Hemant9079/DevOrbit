#!/bin/sh
(
set -eu
export APP_PASSWORD="$(cat /run/secrets/db_password)"
psql -v ON_ERROR_STOP=1 --username postgres --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_password APP_PASSWORD
\getenv db_name POSTGRES_DB
CREATE ROLE devorbit LOGIN PASSWORD :'app_password';
ALTER DATABASE :"db_name" OWNER TO devorbit;
SQL
)
