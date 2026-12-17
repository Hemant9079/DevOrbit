# DevOrbit roadmap

Phases 1 through 3 are implemented locally. Later phases describe proposed milestones.

1. **Foundation** — npm workspaces, responsive shell, route placeholders, themes, API health and local checks.
2. **Projects and tasks** — PostgreSQL, Prisma migrations, project and task CRUD, status filtering, dashboard progress, validation and integration tests. Keep development local until access controls exist.
3. **Identity and collaboration** — GitHub and Google OAuth, database sessions, workspace membership and Owner, Editor and Viewer permissions. Live sign-in requires OAuth client registration. Audit trails, ownership transfer and invitations remain future work.
4. **Source and knowledge** — GitHub repositories, branches, commits, pull requests, project documentation, templates and checklists.
5. **Delivery** — secure environment management, CI/CD and Jenkins, deployment history, guided push-to-deploy workflows, approvals and rollback. Add Redis and BullMQ for jobs and Socket.IO for live updates as needed.
6. **Infrastructure** — Docker images and containers, AWS deployment, Terraform and Ansible. Start with read-only visibility and require explicit approval for changes.
7. **Observability** — centralized logs, health checks, alerts and Nagios. Redact sensitive fields and define retention.
8. **Optional assistance** — contextual troubleshooting with opt-in data sharing and human review.
