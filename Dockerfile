FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS manifests
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS build
RUN npm ci --no-audit --no-fund

FROM build AS api-build
COPY apps/api/ apps/api/
RUN npm run db:generate -w apps/api && npm run build -w apps/api

FROM manifests AS api
ENV NODE_ENV=production
COPY apps/api/prisma apps/api/prisma
RUN npm ci --omit=dev --workspace=apps/api --no-audit --no-fund \
    && npm run db:generate -w apps/api && npm cache clean --force
COPY --from=api-build /app/apps/api/dist apps/api/dist
COPY ops/staging/start.sh /app/start.sh
WORKDIR /app/apps/api
USER node
ENTRYPOINT ["sh", "/app/start.sh"]
CMD ["node", "dist/server.js"]

FROM build AS web-build
COPY apps/web/ apps/web/
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_STANDALONE=1 API_ORIGIN=http://api:4000
RUN npm run build -w apps/web

FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone/ ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static/ apps/web/.next/static/
USER node
CMD ["node", "apps/web/server.js"]
