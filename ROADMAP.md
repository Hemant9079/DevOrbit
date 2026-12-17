# DevOrbit roadmap

Only Phase 1 is in scope for the foundation. Later phases describe proposed milestones.

1. **Foundation** — npm workspaces, responsive shell, route placeholders, themes, API health and local checks.
2. **Projects and tasks** — introduce PostgreSQL and Prisma migrations, project and task CRUD, validation and tests. Keep development local until access controls exist.
3. **Identity and collaboration** — GitHub and Google OAuth, sessions, workspace membership, permissions and audit trails.
4. **Source and knowledge** — GitHub repositories, branches, commits, pull requests, project documentation, templates and checklists.
5. **Delivery** — secure environment management, CI/CD and Jenkins, deployment history, guided push-to-deploy workflows, approvals and rollback. Add Redis and BullMQ for jobs and Socket.IO for live updates as needed.
6. **Infrastructure** — Docker images and containers, AWS deployment, Terraform and Ansible. Start with read-only visibility and require explicit approval for changes.
7. **Observability** — centralized logs, health checks, alerts and Nagios. Redact sensitive fields and define retention.
8. **Optional assistance** — contextual troubleshooting with opt-in data sharing and human review.
