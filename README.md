# DevOrbit

DevOrbit brings planning, source review, documentation, delivery, infrastructure inventory, monitoring and optional troubleshooting into one workspace. The eight phases are integrated on `main`. Keep both servers on loopback during local development. See the [production readiness checklist](ROADMAP.md#production-readiness) before deploying.

## Public preview

Use the [PostgreSQL backup and recovery runbook](ops/backup/README.md) for encrypted backup storage, isolated restore rehearsals and release rollback.

The [free preview guide](ops/preview/README.md) describes a single Render Free service with Neon Free PostgreSQL, GitHub ID restrictions and manual release checks. Use only accounts without payment methods. The Blueprint prepares a deployment and does not publish this checkout.

## Free local staging

Use the [free deployment plan](ops/aws/COSTS.md#free-deployment-plan) with native Node.js and PostgreSQL. No new paid resources or subscriptions are permitted. The [Mumbai estimate](ops/aws/COSTS.md#aws-comparison-only) is for comparison only.

## Optional Docker and deferred cloud staging

Before requesting a live deployment, follow the [first deployment preflight](ops/aws/README.md#first-deployment-preflight). Input validation runs offline by default. AWS reads require an explicit --live flag and a local session.

For a restricted EC2 host with optional Route 53 publication and Caddy HTTPS, follow the [AWS staging runbook](ops/aws/README.md). Cloud changes require separate approval. CI uses a local certificate authority and a reserved test hostname.

Use the [staging runbook](ops/staging/README.md) for an isolated PostgreSQL 18 database, Prisma migrations, Express and standalone Next.js. Only the web server is published at http://127.0.0.1:3300. GitHub Actions builds and smoke-tests this stack with disposable credentials on pull requests to main and pushes to main.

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

## GitHub repositories

Sign in and create or select a project. In Repositories, select Link repository. Enter a GitHub user or organization name to discover public repositories, or enter owner/repository or a public GitHub URL to link it directly. Click a branch to view its commits. Open a commit or pull request on GitHub to see details. Results are paged in groups of 20 and fetched on demand. Unlinking removes only the local association. Public reads use GitHub's unauthenticated API quota.

For private repositories the operator can connect one workspace per API instance using a [GitHub App installation](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app). The sign-in OAuth app is separate. Grant read access to Contents, Pull requests and Metadata. Install on selected repositories only. Disable webhooks if unnecessary. Keep the private key outside the repository, readable only by the API account.

Set the following in apps/api/.env and restart the API.

| Setting | Value |
| --- | --- |
| GITHUB_APP_CLIENT_ID | GitHub App client ID |
| GITHUB_APP_INSTALLATION_ID | Numeric installation ID |
| GITHUB_APP_WORKSPACE_ID | Workspace UUID shown to the owner in Settings |
| GITHUB_APP_KEY_FILE | Absolute path to the GitHub App private key PEM |

Only the owner can browse the installation and share or unlink private repositories. Linking grants every workspace member access to the linked repository's activity, even without an individual GitHub account. Editors can manage public links. Viewers can browse linked activity. Tokens are minted on demand and discarded. GitHub contents are never modified. A renamed repository or visibility change can require unlinking and linking again.

## Documentation and checklists

In Documentation, choose a project and create a document or checklist. Markdown supports headings, lists, links and code. Raw HTML and images are disabled. Each file supports up to 20,000 characters of Markdown and checklists allow 100 items. Checking an item saves immediately. Concurrent edits return a conflict instead of overwriting a newer version.

Save as template creates a reusable workspace copy. Use template creates an independent file in a selected project with all checkboxes reset. You can also create templates directly in Templates. Owners and editors manage content. Viewers can read it. Remove associated files, tasks and repository links before deleting a project.

The API uses the same authentication and workspace headers as projects. GET /entries?projectId=UUID lists project files. Omitting projectId lists templates. POST /entries creates a file, PUT and DELETE /entries/{id} require the current version, and POST /entries/{id}/copy takes a title and target projectId (null for a template). GET and POST /repositories list and create links. DELETE /repositories/{id} unlinks. GET /repositories/discover supports owner and page. GET /repositories/{id}/{branches|commits|pulls} supports page and optional branch for commits.

## Structure and decisions

- apps/web/src/app contains the Next.js App Router layout, overview, module routes and Tailwind v4 theme tokens. Local font packages keep builds independent of remote font services.
- apps/web/src/components contains the responsive shell, health indicator and local shadcn/ui button. apps/web/src/lib holds shared navigation and styling helpers.
- apps/api/src/app.ts defines HTTP behavior. server.ts starts a loopback listener. Tests in apps/api/test use an ephemeral port.
- npm workspaces share one lockfile and quality checks while the services run independently. Next.js rewrites /api/health to the configured Express origin so browsers use same-origin requests.

## Delivery and Jenkins

1. Link a repository. Push with your usual Git client, then choose **Prepare CI** on a commit in Repositories or enter a full 40-character lowercase commit SHA in Pipelines. Queueing is manual. GitHub stays read-only.
2. Refresh to see the worker result. **Deploy** on a successful pipeline preselects its revision. Choose staging or production and request approval. Editors and owners can submit requests. Viewers have read access only.
3. An owner reviews the repository, exact SHA and environment, then approves or cancels. Owners may approve their own requests. Requesters can cancel their own pending work. One release can be pending per project and environment.
4. **Request rollback** on an older successful release proposes that revision for the same environment. It needs fresh approval and uses current variables. Rollback does not restore databases or previous secrets. The last reported success remains current until another release succeeds. Projects with history cannot be deleted.

Use Environment to create or replace write-only `APP_` variables as an owner. Only names and timestamps appear in the workspace. AES-256-GCM binds each encrypted value to its workspace, project, environment and name. Keep the key outside the database and back it up securely. Changing the key requires re-encrypting or replacing existing values. Pending releases block variable edits.

### Worker setup

The API uses PostgreSQL as a durable pull queue. One API instance binds one trusted project and GitHub repository. No Jenkins server is installed by the app.

- In apps/api/.env set DELIVERY_PROJECT_ID to the project UUID and DELIVERY_GITHUB_ID to its numeric GitHub repository ID. Find both in the authenticated GET /api/repositories response under links, in projectId and githubId.
- Generate independent values for DELIVERY_ENCRYPTION_KEY, DELIVERY_CI_TOKEN and DELIVERY_RELEASE_TOKEN. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` separately for each in a private terminal. Never commit these values. Restart the API. Review the backlog before connecting workers. Queued work survives restarts and unlinking. Cancel unwanted requests explicitly.
- Provision two Jenkins jobs from [the trusted pipeline definition](ops/jenkins/Jenkinsfile). Use separate credential scopes and isolated Linux agents. Replace the agent label in each job with its own restricted label. Store only the matching worker token in each folder as Secret Text named `devorbit-worker`. Keep job configuration, worker files and credentials outside project control. Install Node.js 22.14+ and [worker.mjs](ops/jenkins/worker.mjs) at /opt/devorbit/worker.mjs.
- Set DEVORBIT_API to the Express origin without a trailing slash, such as http://127.0.0.1:4000 on the same host. For remote agents use a restricted HTTPS gateway to /worker only. Never log bodies or authorization headers. Next.js does not proxy worker routes.
- Set DEVORBIT_HANDLER on each agent to an absolute, administrator-owned executable path. This site-specific executable receives five arguments in order — CI, DEPLOY or ROLLBACK as the operation, numeric GitHub ID, SHA, target (ci, staging or production), and run UUID. Validate the operation, repository identity and exact commit against a trusted remote. Run CI in an isolated sandbox without worker credentials. Publish a verified immutable artifact keyed by repository and SHA. The separate release handler must verify provenance and apply that artifact to the approved target. Never execute untrusted checkout scripts with release secrets. Only release handlers receive the target's APP_ variables. Handlers must be idempotent by run UUID and exit zero only after success. Handler output is suppressed.

Each scheduled job claims at most one run per minute via POST /worker/claim and reports its result to POST /worker/finish with a bearer token and Jenkins build number. There is no automatic replay. If a worker disappears, stop the external job and reconcile the target first. **Mark failed** only changes the DevOrbit record. No logs, automatic pushes, cloud provisioning or live status streaming are included.

## Infrastructure setup

Phase 6 starts with a read-only inventory. Link one project per API instance by setting INFRA_PROJECT_ID in apps/api/.env to the UUID returned by GET /api/projects. Every workspace member can read the bound inventory. Leave unused sources blank or disabled. Restart the API after configuration.

| Source | API host configuration | Visible data |
| --- | --- | --- |
| Docker | Set INFRA_DOCKER=true with Docker CLI and a trusted context. Label containers and images individually with devorbit.project equal to the project UUID. | Container name, image and state. Image repository, tag, ID and size. |
| AWS | Set INFRA_AWS_REGION and configure AWS CLI v2 with a dedicated identity permitted to describe EC2 instances. Use the devorbit.project tag with the UUID. | Matching EC2 IDs, types, region and state. |
| Terraform | Set INFRA_TERRAFORM_DIR to an absolute, trusted, initialized directory dedicated to the project. Install Terraform and configure read access to the selected state. | Resource addresses from terraform state list with instance keys masked. |
| Ansible | Set INFRA_ANSIBLE_DIR to an absolute, dedicated playbook directory. | Top-level YAML filenames only. No playbook parsing or execution. |

Use a trusted PATH, protected directories and least-privilege read access. Keep untrusted checkouts away from provider configuration. Docker access should use a restricted read-only proxy where possible. Resource names and filenames must be safe to share with workspace members.

Open Infrastructure, choose the project and select a source. Refresh makes a new request. GET /api/infrastructure/{projectId}/{docker|aws|terraform|ansible} checks membership before reading. Provider calls time out after seven seconds with a 1 MiB output limit per command. Inventory is read on demand and is not stored. No infrastructure changes or AWS deployments are available in this increment.

## Monitoring setup

Open Monitoring and select a project. The page shows the latest check results, open alerts and logs in pages of 50. Refresh for new reports. Viewers can read. Owners and editors can acknowledge the current incident. Acknowledgement leaves the issue open until recovery. A severity change starts a fresh incident. Error logs alone do not trigger alerts. Alerts stay inside DevOrbit.

Configure one project per API instance using MONITOR_PROJECT_ID in apps/api/.env. Each source is optional. Restart the API after configuration.

- Set MONITOR_HEALTH_URL to a trusted HTTPS endpoint or an HTTP loopback URL such as http://127.0.0.1:4000/health. Exclude credentials, query strings and fragments. The Express listener sends a GET on startup and every minute after completion with a five-second timeout and no redirects. A 2xx response is healthy. Only status and elapsed time are recorded.
- Set MONITOR_LOG_TOKEN and MONITOR_NAGIOS_TOKEN to separate 32-byte random values in lowercase hexadecimal. Generate each independently using the command in Worker setup. Keep them outside source control. Send each token in an Authorization bearer header to the corresponding Express endpoint using a trusted HTTPS gateway or loopback. Limit request rates at the gateway. Browser origins and session cookies do not authorize ingestion.
- POST /telemetry/logs accepts JSON arrays of 1–50 entries up to 32 KiB per request. Each entry has exactly service, level and message. Use DEBUG, INFO, WARN or ERROR. Send only sanitized text up to 1,000 characters per message. The API replaces messages matching common credential, URL, email and long-token patterns with [redacted] before storage. Pattern matching can miss secrets and hide harmless text. Remove sensitive data at the source.

Example log payload using sample data

```json
[{"service":"example-api","level":"INFO","message":"Request completed"}]
```

### Nagios Core

POST /telemetry/nagios takes a host, service and integer state from 0 through 3 for OK, WARNING, CRITICAL and UNKNOWN respectively. Only send trusted, non-sensitive identifiers. The combined host and service including the separator must fit 80 characters. Do not send plugin output.

Install [report.mjs](ops/nagios/report.mjs) on a trusted Node.js 22.14+ host. Give the reporting account read access to a protected JSON file outside the repository with fields `origin` (Express origin without trailing slash) and `token` (MONITOR_NAGIOS_TOKEN). Use a fixed command such as `node /opt/devorbit/report.mjs /etc/devorbit/nagios.json` in a dedicated service reporting hook. Supply NAGIOS_HOSTNAME, NAGIOS_SERVICEDESC and NAGIOS_SERVICESTATEID via the environment. Never interpolate names into shell commands. Restrict forwarding to the bound project's services. See [Nagios macros](https://assets.nagios.com/downloads/nagioscore/docs/nagioscore/4/en/macros.html) and [performance data processing](https://assets.nagios.com/downloads/nagioscore/docs/nagioscore/4/en/perfdata.html). Send regular results, including recovery. A change-only hook leaves steady services stale.

HTTP checks become stale after three minutes and Nagios reports after fifteen. Silence does not clear an existing alert. The API excludes logs and last reports older than seven days and prunes them at startup and hourly. Active incidents retain their opening and acknowledgement timestamps while reports continue. Deleting a project removes its monitoring data. Run one API scheduler per monitored project. Storage and polling are PostgreSQL-backed with no external queue.

## Optional AI assistance

Assistance is off by default. After deciding which project may share data, configure these values in the API environment and restart Express. No web credentials or database migration are needed.

| Variable | Purpose |
| --- | --- |
| AI_PROJECT_ID | Approved project UUID from the authenticated projects API |
| OPENAI_MODEL | A text model available to your account that supports the [Responses API](https://developers.openai.com/api/docs/quickstart) |
| OPENAI_API_KEY | Dedicated server-side API key from your secret manager |

Leave any value blank to disable the integration. Apply provider spending limits and appropriate authorization for the project before enabling. This version supports one project per API process.

1. As an owner or editor, select **Troubleshoot** on an open alert, a non-redacted warning or error log, or a failed pipeline, deployment or rollback.
2. Choose **Preview evidence**. Express reads that record locally. Check the exact JSON, recipient and model. Cancel if any text is private or unsuitable. Log pattern matching may miss secrets.
3. Check the consent box and choose **Send to OpenAI**. This sends the displayed JSON with fixed troubleshooting instructions. Closing the dialog after sending cannot recall the request. Every retry needs a new preview and consent.
4. Verify the plain-text advice. Discard it or choose **Draft task**, edit the title and description, approve workspace sharing and select **Create task**. Nothing runs automatically. This creates an ordinary project task with its normal retention and permissions.

Alert previews contain source, service description, status and detail. Log previews contain severity and the selected redacted message. Run previews contain operation, target, failure state, build assignment and duration. Build logs, code, credentials, environment variables and repository metadata are excluded. Run metadata alone may be insufficient to identify the cause.

POST /assistance/{projectId}/preview takes kind (alert, log or run) and record id. POST /assistance/{projectId}/diagnose also requires the preview receipt and consent set to true. Use the normal workspace and origin headers. Express verifies membership, role, project, record and incident before sharing. Single-use receipt hashes expire after five minutes. Restarting the API invalidates them. Each API process limits requests to five per user per minute. Multi-instance hosting needs shared receipt and rate-limit storage.

DevOrbit does not persist prompts or suggestions unless a person explicitly saves a task. Provider calls use `store: false` and no tools. Provider-side retention rules and API charges can still apply. Review [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) before enabling. Verification uses synthetic records and a mocked provider.

## Checks and builds

[Verify DevOrbit](.github/workflows/verify.yml) runs on pull requests targeting `main` and pushes to `main`. Each job installs from the lockfile, checks production dependencies for high or critical advisories, generates Prisma Client, applies migrations to disposable PostgreSQL 18, and runs the checks below. It uses no deployment or provider credentials. The workflow also checks the Jenkins and Nagios scripts for syntax errors.

The root npm overrides are scoped to `@prisma/config@6.19.3`. They select `deepmerge-ts@8.0.2` and `effect@3.22.6` to address [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) and [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw). Review these pins on every Prisma update. Remove them once the upstream versions pass the audit and migration checks on their own.

The integration suite sets the test connection before loading Prisma and checks the connected database name before writing. Use a distinct database name ending in `_test`. A clean verification environment needs only TEST_DATABASE_URL after installing packages and generating Prisma Client. Run `npm run db:test -w apps/api` to apply the test migrations first.

Tests use local HTTP requests, PostgreSQL and simulated provider responses. For live verification, sign in with each configured provider, check the account in Settings, switch workspaces, sign out and confirm protected data is inaccessible.

```sh
npm audit --omit=dev --audit-level=high
npm run lint
npm run typecheck
npm test
npm run build
```

The build compiles both workspaces. To run the compiled apps locally, use `npm start -w apps/api` and `npm start -w apps/web` in separate terminals. ESLint 9 is retained for the peer ranges of the React, import and accessibility plugins. Revisit when those plugins support ESLint 10.

See [engineering guidance](AGENTS.md) and the [roadmap](ROADMAP.md).
