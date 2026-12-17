# DevOrbit

A local developer workspace for planning, delivery and operations. Phase 2 supports persistent projects and tasks. The overview shows real completion counts and recent updates. Delivery and infrastructure integrations are planned. There is no login or tenant isolation. Keep both servers on loopback and do not expose them publicly.

## Local development

Use Node.js 22.14 or later on a supported LTS release, npm 10 or later and PostgreSQL (tested on 18). Create two empty databases owned by a dedicated non-superuser. Copy apps/api/.env.example to apps/api/.env and replace both URLs with your connection strings. The separate test database name must end in _test. URL-encode any special characters in credentials. From the repository root run

```sh
npm ci
npm run db:generate -w apps/api
npm run db:migrate -w apps/api
npm run db:test -w apps/api
npm run dev
```

Open http://localhost:3000 and check http://127.0.0.1:4000/health. Stop both with Ctrl+C. To run separately, use `npm run dev -w apps/api` and `npm run dev -w apps/web` in different terminals.

The overview checks the API when opened and on manual refresh. A successful response is HTTP 200 with `{"status":"ok"}`. This measures process availability only. Search pages with Ctrl+K or Cmd+K. Use the theme toggle to save a browser preference.

## Configuration

The API loads DATABASE_URL from apps/api/.env. Only the test migration and integration tests need TEST_DATABASE_URL. For custom ports, copy apps/web/.env.example to apps/web/.env.local. Set PORT in the API and API_ORIGIN in the web app to matching values. Use an origin without a trailing slash. Restart development servers or rebuild after changes. Never commit private environment files.

The initial Windows workspace uses a separate local PostgreSQL instance on port 55432. If it is stopped after a reboot, start that existing cluster from PowerShell with

```powershell
pg_ctl -D "$env:LOCALAPPDATA\DevOrbit\pg18" -l "$env:LOCALAPPDATA\DevOrbit\server.log" -o "-p 55432 -h 127.0.0.1" -w start
```

## Projects and tasks

Create a project from Overview or Projects. Select a project name to filter Tasks. Create a task, then edit its status or move it between projects. Delete or move all tasks before deleting a project. Deletions require confirmation in the UI.

Express exposes GET and POST on /projects and /tasks, and GET, PATCH and DELETE on each resource followed by /{id}. Next.js forwards these paths under /api. Send JSON with a unique project name (100 characters maximum) or a task title (160 maximum) and projectId. Both accept description (2000 maximum). Task status is TODO, IN_PROGRESS or DONE. GET /tasks accepts projectId and status filters. Project lists include done and total counts. The UI refreshes after successful writes. Large workspaces will need pagination in a future release.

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
