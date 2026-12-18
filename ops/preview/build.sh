#!/usr/bin/env bash
set -euo pipefail
npm ci --include=dev --no-audit --no-fund
npm run db:generate -w apps/api
API_ORIGIN=http://127.0.0.1:4000 npm run build
