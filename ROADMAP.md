# DevOrbit roadmap

The eight phases are integrated on `main`. Production readiness is in progress.

1. **Foundation** — npm workspaces, responsive shell, route placeholders, themes, API health and local checks.
2. **Projects and tasks** — PostgreSQL, Prisma migrations, project and task CRUD, status filtering, dashboard progress, validation and integration tests. Keep development local until access controls exist.
3. **Identity and collaboration** — GitHub and Google OAuth, database sessions, workspace membership and Owner, Editor and Viewer permissions. Live sign-in requires OAuth client registration. Audit trails, ownership transfer and invitations remain future work.
4. **Source and knowledge** — read-only GitHub discovery, project links, branches, commits and pull requests. Project Markdown, reusable workspace templates and versioned checklists. Private reads require a configured GitHub App installation.
5. **Delivery** — commit-based CI, Jenkins pull workers, encrypted environment variables, deployment history, owner approval and rollback. A live Jenkins installation needs trusted site-specific handlers. Multiple worker bindings, automatic push triggers, live updates and log streaming remain future work.
6. **Infrastructure** — read-only project inventory for Docker containers and images, AWS EC2 instances, Terraform resource addresses and Ansible playbook filenames. AWS deployment and infrastructure changes remain pending and require explicit approval.
7. **Observability** — project logs with sensitive-message redaction, seven-day retention, scheduled HTTP checks, Nagios Core reports and in-app alerts with acknowledgement and recovery. Live provider setup, notification channels and multiple health targets remain future work.
8. **Optional assistance** — per-request previews and explicit consent for selected alerts, logs and failed runs. Advice can be discarded or reviewed and edited into a task. Live OpenAI use requires project binding, a model and a server-side key.

## Production readiness

- [x] Consolidate the eight phase branches on `main` and verify installation from the lockfile.
- [x] Bind Prisma to the dedicated test database before importing application modules and verify the connection before test writes.
- [x] Patch the Prisma configuration dependencies with scoped overrides and verify the production dependency audit.
- [x] Add a GitHub Actions workflow for clean builds and isolated PostgreSQL tests on pull requests and pushes to main.
- [x] Confirm the first hosted workflow run on PR #1.
- [x] Containerize the web and API, isolate PostgreSQL, gate startup on migrations and add Compose staging checks.
- [ ] Review temporary dependency overrides when upgrading Prisma.
- [x] Define the AWS staging stack, opt-in DNS record and HTTPS proxy with isolated CI coverage.
- [x] Add offline target validation, optional read-only AWS checks and a reviewed AMI parameter.
- [x] Estimate monthly Mumbai staging costs and document deployment, approval and rollback steps in [the staging plan](ops/aws/COSTS.md).
- [x] Adopt free local staging with native Node.js and PostgreSQL. Defer paid AWS hosting, public DNS and cloud provisioning.
- [x] Prepare a [free public preview](ops/preview/README.md) with a single web service, hosted PostgreSQL configuration, restricted login and isolated smoke checks.
- [ ] Confirm no-payment accounts and owner approval, deploy the reviewed revision, then verify live HTTPS, memory, free quotas, OAuth and persistence.
- [x] Add a PostgreSQL backup runbook and rehearse restore and data rollback using isolated synthetic data.
- [x] Schedule encrypted live preview backups with Windows Task Scheduler and verify a live archive in an isolated PostgreSQL restore.
- [x] Verify configured preview providers, review access and secrets, and rehearse a Render rollback with isolated synthetic data. See the [readiness record](ops/preview/READINESS.md).
- [ ] Review main branch protection and measure preview memory and quota headroom before broader access.
