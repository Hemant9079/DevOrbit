# DevOrbit

A developer workspace for planning, delivery and operations. Phase 1 provides a responsive overview, navigation and an Express health check. The ten module pages describe future features. No user accounts, persistent data, cloud access or external integrations are required.

## Local development

Use Node.js 22.14 or later on a supported LTS release and npm 10 or later. From the repository root run

```sh
npm ci
npm run dev
```

Open http://localhost:3000 and check http://127.0.0.1:4000/health. Stop both with Ctrl+C. To run separately, use `npm run dev -w apps/api` and `npm run dev -w apps/web` in different terminals.

The overview checks the API when opened and on manual refresh. A successful response is HTTP 200 with `{"status":"ok"}`. This measures process availability only. Search pages with Ctrl+K or Cmd+K. Use the theme toggle to save a browser preference.

## Configuration

Defaults work without environment files. For custom ports, copy apps/api/.env.example to apps/api/.env and apps/web/.env.example to apps/web/.env.local. Set PORT in the API and API_ORIGIN in the web app to matching values. Use an origin without a trailing slash. Restart development servers or rebuild after changes. Never commit private environment files.

## Structure and decisions

- apps/web/src/app contains the Next.js App Router layout, overview, module routes and Tailwind v4 theme tokens. Local font packages keep builds independent of remote font services.
- apps/web/src/components contains the responsive shell, health indicator and local shadcn/ui button. apps/web/src/lib holds shared navigation and styling helpers.
- apps/api/src/app.ts defines HTTP behavior. server.ts starts a loopback listener. Tests in apps/api/test use an ephemeral port.
- npm workspaces share one lockfile and quality checks while the services run independently. Next.js rewrites /api/health to the configured Express origin so browsers use same-origin requests.

## Checks and builds

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The build compiles both workspaces. To run the compiled apps locally, use `npm start -w apps/api` and `npm start -w apps/web` in separate terminals. ESLint 9 is retained for the peer ranges of the React, import and accessibility plugins. Revisit when those plugins support ESLint 10.

See [engineering guidance](AGENTS.md) and the [roadmap](ROADMAP.md).
