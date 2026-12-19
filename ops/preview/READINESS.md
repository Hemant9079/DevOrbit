# Preview release readiness

Use the [free preview runbook](README.md) and [PostgreSQL recovery runbook](../backup/README.md). Approval covers the specific release or rollback target. Review changes to access, credentials or provider plans separately.

## Verify configured providers and access

- Confirm the Render Free service uses the reviewed GitHub revision, has automatic deployment disabled and serves HTTPS with /api/health. Compare billing usage and payment-method status against the current [Render Free limits](https://render.com/docs/free).
- Check the GitHub provider list and review the OAuth application's exact HTTPS callback and allowed GitHub account IDs. Keep the GitHub OAuth pair in Render's runtime environment. Check anonymous API responses and confirm /api/worker and /api/telemetry stay outside the web proxy.
- Compare Render's environment variable names with the approved inventory. The standard preview uses NODE_VERSION, PREVIEW_DATABASE_URL, PREVIEW_GITHUB_IDS, GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET. Verify the database URL uses the dedicated runtime role and TLS without displaying its value. Keep migration credentials separate. Compare script and service settings with the reviewed Blueprint.
- Check Neon project membership and effective privileges. The runtime role needs access to application tables. The backup role needs read access, including migration history. Neither role needs schema administration. Keep the scoped Neon MCP registration on OAuth in read-only mode.
- Review GitHub collaborator roles, default Actions token permissions, repository and environment secret inventories, and protection for main. Keep standard runners and isolated synthetic fixtures. Record gaps and review them with the repository owner.

## Rehearse a Render rollback

1. Select a known good baseline revision and a distinct, reviewed candidate with the same Prisma migration history. Confirm GitHub checks for both. Record the target service and database identifiers and obtain approval for the isolated rehearsal.
2. Verify the current free allocation. Create a temporary Render Free service with automatic deployments off and a separate Neon Free project. Migrate the new database and create a scoped runtime role. Seed a synthetic workspace, project and short-lived test session. Use test account IDs and omit OAuth and other provider secrets.
3. Deploy the baseline and verify health and authenticated access to the synthetic project. Record the successful deployment ID and commit. Deploy the candidate and record its distinct successful deployment ID. Make a second synthetic write while the candidate runs.
4. Select the baseline deployment in the temporary service's history or use the [Render rollback API](https://api-docs.render.com/reference/rollback-deploy) with its deployment ID. Confirm the rollback reaches Live and reports the original commit. Verify both synthetic records, health, anonymous access denial, and the exclusions for worker and telemetry routes.
5. Confirm the live preview still reports the original deployment. Remove the temporary service and database after approval. Record what ran, what passed, the cleanup result and any remaining gaps.

Render reuses the earlier build and its supported deploy settings. PostgreSQL writes persist across the code rollback. For incompatible schema changes, follow the database recovery runbook and verify a separate restore before switching traffic. Review the [Render rollback guidance](https://render.com/docs/rollbacks) for build retention and environment behavior.

## Provider review on 2026-12-19

| Area | Verified |
| --- | --- |
| Render | Live preview on Free with automatic deploys off. Hobby workspace with no card and free capacity for the drill. |
| GitHub OAuth | GitHub enabled, Google disabled, exact HTTPS callback and PKCE redirect. Runtime OAuth pair present and a single GitHub account allowlisted. |
| Public endpoints | HTTPS and health passed. Anonymous project and session calls returned 401. Worker and telemetry routes returned 404. |
| Runtime secrets | Only the expected five environment variable names were present. Zero secret files. Database URL names the application role and requires TLS. |
| Neon | Free plan with distinct owner, application and backup roles. Project-scoped MCP configuration uses read-only OAuth. All seven project skills are installed. |
| GitHub | One repository administrator. Default workflow token permissions are read-only. Zero repository Actions secrets and zero GitHub deployment environments. |

GitHub reported zero active rules for main, and the branch protection flag was false. Requiring review and the standard verification jobs remains an owner decision. Scope the preview review to the currently configured providers. A sustained memory and quota review is still pending.

## Isolated rollback result

On 2026-12-19 the temporary Render Free service reached Live on baseline 2782c7c and candidate e189f04. The two reviewed revisions shared application code and migrations. The test isolated Render's deployment behavior from changes to the database schema.

The Render rollback API returned the service to baseline 2782c7c. Authenticated reads returned both the baseline project and the project written on the candidate. Health returned 200, anonymous project access returned 401, and the worker and telemetry paths returned 404. The published preview continued serving its original e189f04 deployment. No live database records were copied into the drill.
