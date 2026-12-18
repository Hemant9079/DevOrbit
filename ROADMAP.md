# DevOrbit roadmap

Phases 1 through 5 are implemented locally. Phase 6 includes read-only inventory. Phase 7 includes local monitoring and ingestion.

1. **Foundation** — npm workspaces, responsive shell, route placeholders, themes, API health and local checks.
2. **Projects and tasks** — PostgreSQL, Prisma migrations, project and task CRUD, status filtering, dashboard progress, validation and integration tests. Keep development local until access controls exist.
3. **Identity and collaboration** — GitHub and Google OAuth, database sessions, workspace membership and Owner, Editor and Viewer permissions. Live sign-in requires OAuth client registration. Audit trails, ownership transfer and invitations remain future work.
4. **Source and knowledge** — read-only GitHub discovery, project links, branches, commits and pull requests. Project Markdown, reusable workspace templates and versioned checklists. Private reads require a configured GitHub App installation.
5. **Delivery** — commit-based CI, Jenkins pull workers, encrypted environment variables, deployment history, owner approval and rollback. A live Jenkins installation needs trusted site-specific handlers. Multiple worker bindings, automatic push triggers, live updates and log streaming remain future work.
6. **Infrastructure** — read-only project inventory for Docker containers and images, AWS EC2 instances, Terraform resource addresses and Ansible playbook filenames. AWS deployment and infrastructure changes remain pending and require explicit approval.
7. **Observability** — project logs with sensitive-message redaction, seven-day retention, scheduled HTTP checks, Nagios Core reports and in-app alerts with acknowledgement and recovery. Live provider setup, notification channels and multiple health targets remain future work.
8. **Optional assistance** — contextual troubleshooting with opt-in data sharing and human review.
