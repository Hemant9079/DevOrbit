# DevOrbit engineering guide

These instructions apply throughout this repository.

## Scope and architecture

- Build in small, independently verifiable phases. Follow ROADMAP.md and the current task. Keep future features out of the active phase.
- Keep Next.js App Router UI in apps/web and Express REST endpoints in apps/api. Use strict TypeScript, meaningful names and focused reusable modules. Prefer server components unless browser state or interaction is needed.
- Keep the Express app separate from the process listener. Validate inputs and configuration, handle failures explicitly and return safe errors. Never commit credentials, log secrets or expose private configuration in client code. Update environment examples when configuration changes.
- Use PostgreSQL through Prisma when persistence is introduced. Add Redis, BullMQ, Socket.IO and provider SDKs only when a feature requires them. Keep AI optional and contextual.
- Use compatible stable packages and commit the npm lockfile. Avoid redundant abstractions and dependencies.

## Interface

- Design for developers. Use compact headers, clear hierarchy, practical tables, sidebars, panels and split views. Keep copy concise and action labels specific.
- Use Tailwind, local shadcn/ui components, Lucide React icons, Inter for UI and JetBrains Mono for code. Share theme tokens. Support light and dark modes, mobile layouts, keyboard navigation, accessible names and visible focus.
- Never use emojis in the interface. Avoid decorative gradients, glass effects, glows, excessive cards, oversized headings, welcome banners and gratuitous animation.
- Show real API results or honest empty, loading, failed and planned states. Label any samples explicitly. Never fabricate metrics, integration status or working controls.
- Keep page definitions in apps/web/src/lib/navigation.ts. When replacing a placeholder with its own route, exclude it from the dynamic page's static parameters.

## Optional AI assistance

Keep assistance disabled until an administrator binds a project and configures the provider. Only owners and editors may preview and send. Require a new single-use preview and explicit consent for each provider call. Build a minimal allowlisted payload on the server and verify the source again at send time. Never accept client prompts or send credentials, environment values, raw provider output, workspace identifiers, source files or repository URLs. Keep suggestions as untrusted plain text. Require human review before saving any draft and never give the model execution tools. Use simulated responses in automated tests and never send real project data during verification.

## Monitoring

Keep /telemetry off the web proxy. Use separate ingestion credentials for logs and Nagios, scoped to an administrator-configured project. Never store raw HTTP response bodies, Nagios plugin output or sensitive log fields. Keep the probe URL server-side and disable redirects. Preserve the seven-day window, incident-specific acknowledgements, workspace isolation and read-only viewer access. Use synthetic events and loopback health endpoints for verification.

## Infrastructure

Keep the public preview on one free web service. Do not attach payment methods or enable automatic deployments. Require a numeric GitHub ID allowlist at sign-in and on existing sessions. Only Next.js can bind publicly. Keep preview secrets out of builds, tests and CI. Run the preview tests from ops/preview/README.md after a production build. Use only standard free runners on public repositories.

Use only free resources and software. Prefer native local checks. If a service can incur charges, use a free alternative. Do not rely on trials, expiring credits or unverified quotas. Keep AWS deployment deferred and ops/aws/COSTS.md aligned with the template for comparison only. Skip metered hosted runs when free execution cannot be confirmed. A change to this policy and explicit owner approval are required before spending.

Use synthetic inputs for ops/aws/preflight.test.mjs. Keep preflight offline by default and restrict --live to operator-initiated reads. Keep the reviewed Ubuntu image ID fixed during DNS changes.

Keep AWS staging changes in ops/aws. Require explicit approval for stack changes, DNS publication and deployment. Keep DNS off by default, HTTPS limited to the approved reviewer IP and application ports private. Test TLS with the local issuer and reserved test hostname only. Never give PR workflows AWS credentials.

Keep inventory read-only. Require verified workspace membership and an explicit server-side project binding before provider access. Accept no executable, path, region or arbitrary command from the browser. Restrict Docker and EC2 reads by project label or tag. Keep raw state, provider diagnostics, variable values and playbook contents out of API responses. Use fixtures for tests. Require explicit approval before any future infrastructure mutation.

## Delivery

Keep worker routes off the Next.js proxy. Use independent machine credentials for CI and releases. Never send variables to CI or return values to the browser. Keep Jenkins executables and credentials outside untrusted checkouts. Preserve the approved target, successful source revision and immutable run history. Serialize claims and target changes. Require owner approval for deployments and rollbacks. Never use real release targets during tests.

## Verification

Use the [PostgreSQL recovery runbook](ops/backup/README.md) for backups and rollbacks. Rehearsals use synthetic data in uniquely named loopback databases ending in _test. Verify restoration into a separate empty database and preserve the original. Keep backup archives and credentials outside the repository.

Keep the Docker build context allowlisted. Never bake environment files or credentials into images. Publish only the loopback web port. Keep the database administrator secret out of application services. Verify changes with an isolated Compose project, a fresh database ending in _test and node ops/staging/smoke.mjs. Never delete persistent staging volumes during verification.

Treat Express as the authorization boundary. Scope every project and task query by a verified membership. Keep provider credentials server-side and never persist OAuth access tokens or raw session cookies. Do not auto-link provider identities. Exercise cross-workspace access, revocation and viewer restrictions in integration tests.

Use the migrations under apps/api/prisma. Keep the web and API servers bound to loopback until access controls exist. Run integration tests only with a dedicated TEST_DATABASE_URL ending in _test. Never reset a developer database for testing. Preserve the restriction against deleting projects with tasks.

Keep repository access read-only. Restrict installation discovery and private linking to the configured workspace owner. Never expose GitHub App keys or installation tokens. Preserve project deletion restrictions for linked repositories and files. Keep template copies independent, reset copied checklists and enforce entry version checks.

Set the test database connection before importing any module that loads Prisma. Verify the connected database name before writing fixtures. The integration suite must work with TEST_DATABASE_URL alone.

For Prisma updates, review the scoped npm overrides, install from the lockfile, regenerate the client, verify test migrations and run the production dependency audit. Keep pull-request checks isolated from live credentials and production infrastructure.

Run npm run lint, npm run typecheck and npm test from the root. Run the Next.js build separately from type generation. Add relevant tests for each change. Check affected routes and interactions locally, including both themes and narrow screens for UI changes. Keep README.md, AGENTS.md and ROADMAP.md aligned with actual behavior. Report unresolved checks and architectural decisions.
