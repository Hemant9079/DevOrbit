#!/usr/bin/env bash
set -euo pipefail
[[ "${STAGING_HOST:-}" == staging.example.test && "${STAGING_DB:-}" == devorbit_test ]]
host=staging.example.test
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for attempt in {1..20}; do
  if docker compose exec -T proxy cat /data/caddy/pki/authorities/local/root.crt > "$tmp/ca.pem"; then
    break
  fi
  sleep 1
done
test -s "$tmp/ca.pem"
request() {
  curl --silent --show-error --noproxy '*' --max-time 10 --cacert "$tmp/ca.pem" \
    --connect-to "$host:80:127.0.0.1:18080" --connect-to "$host:443:127.0.0.1:18443" "$@"
}
origin="https://$host"
redirect=$(request -o /dev/null -w '%{http_code} %{redirect_url}' "http://$host/api/health")
[[ "$redirect" == "308 $origin/api/health" ]]
request --fail "$origin/api/health" | grep -F '"status":"ok"'
for path in worker/claim telemetry/logs; do
  [[ $(request -o /dev/null -w '%{http_code}' "$origin/api/$path") == 404 ]]
done
logout() {
  request -o /dev/null -D "$tmp/headers" -w '%{http_code}' -X POST -H "Origin: $1" "$origin/api/auth/logout"
}
[[ $(logout "http://$host") == 403 ]]
[[ $(logout "$origin") == 204 ]]
grep -Eiq '^set-cookie: __Host-devorbit=.*; Secure' "$tmp/headers"
echo "HTTPS routing and secure session checks passed"
