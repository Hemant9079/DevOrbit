# DevOrbit

A local developer workspace for planning, delivery and operations. Phase 3 adds GitHub and Google sign-in, database sessions and team workspaces to projects and tasks. Delivery and infrastructure integrations are planned. Keep both servers on loopback during local development.

## Local development

Use Node.js 22.14 or later on a supported LTS release, npm 10 or later and PostgreSQL (tested on 18). Create two empty databases owned by a dedicated non-superuser. Copy apps/api/.env.example to apps/api/.env and replace both URLs with your connection strings. The separate test database name must end in _test. URL-encode any special characters in credentials. From the repository root run

```sh
npm ci
npm run db:generate -w apps/api
npm run db:migrate -w apps/api
npm run db:test -w apps/api
npm run dev
```

Configure a provider below, then open http://127.0.0.1:3000 and check http://127.0.0.1:4000/health. Stop both with Ctrl+C. To run separately, use `npm run dev -w apps/api` and `npm run dev -w apps/web` in different terminals.

## Sign-in and teams

Use the same host throughout. The default APP_ORIGIN is http://127.0.0.1:3000. Register at least one provider and set both corresponding values in apps/api/.env, then restart the API. Leave unused values blank. Never put provider secrets in web configuration.

| Registration | API variables | Authorized callback URL |
| --- | --- | --- |
| [GitHub OAuth app](https://github.com/settings/developers) | GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET | http://127.0.0.1:3000/api/auth/github/callback |
| [Google web application](https://console.cloud.google.com/auth/clients) | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | http://127.0.0.1:3000/api/auth/google/callback |

For Google configure consent and add your test users if the app is in testing. For GitHub use APP_ORIGIN as the homepage. With no provider configured the app displays setup instructions and protected data remains inaccessible. For an HTTPS environment set APP_ORIGIN and register matching HTTPS callback URLs. Provider setup guides cover [GitHub authorization](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps) and [Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).

Each provider and subject pair has its own account and personal workspace. Accounts are never merged by name or email. Sign-in requests profile access only. The server exchanges the code with PKCE, consumes the browser-bound state once within ten minutes, and discards provider tokens after profile lookup. A seven-day HttpOnly SameSite=Lax cookie identifies a revocable database session. Secure cookies are enabled on HTTPS. Signing out invalidates the current session.

Open Settings to create a workspace or copy your account ID. Give the ID to an owner who can add you as a Viewer or Editor. Refresh the page to see new memberships, then select a workspace in the header. Editors manage projects and tasks. Viewers can read them. Only owners can add, change and remove other members. Owners cannot be demoted or removed. Ownership transfer and email invitations are outside this phase.

The API expects the session cookie, X-Workspace-Id for project, task and member routes, and an Origin matching APP_ORIGIN on writes. GET /auth/session lists memberships. POST /workspaces creates a workspace. GET and POST /workspaces/members list and add members. PATCH and DELETE /workspaces/members/{userId} change or revoke membership. Browser paths use the /api prefix.

The migration preserves any pre-authentication projects in an unassigned workspace named Phase 2 projects. A database administrator must verify the intended owner and insert an OWNER membership with that workspace ID and the verified user ID. No one automatically inherits this data.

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

Tests simulate both external providers, then use real HTTP requests and the isolated PostgreSQL test database. For live verification, sign in with each configured provider, check the account in Settings, switch workspaces, sign out and confirm protected data is inaccessible.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The build compiles both workspaces. To run the compiled apps locally, use `npm start -w apps/api` and `npm start -w apps/web` in separate terminals. ESLint 9 is retained for the peer ranges of the React, import and accessibility plugins. Revisit when those plugins support ESLint 10.

See [engineering guidance](AGENTS.md) and the [roadmap](ROADMAP.md).
