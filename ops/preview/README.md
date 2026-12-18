# Public preview at zero new spend

Use **one Render Free web service and one Neon Free Postgres project** for occasional, invitation-only reviews. The web address is public. Workspace access requires a listed GitHub account and verified membership. This setup has no uptime guarantee. Do not put production or sensitive data here.

## Check costs before connecting

- Use a free Render workspace with **no payment method**, no paid add-ons, no other active services consuming the allocation and no automatic upgrades. Check the [current free limits](https://render.com/docs/free). One instance can use up to the shared 750 hours per month. Idle services sleep after 15 minutes, so first requests can be slow. With no payment method, over-limit services or builds can be suspended. Never add a card to resume service.
- Use [Neon Free](https://neon.com/pricing) without a payment method. Check [storage, compute and transfer](https://neon.com/docs/introduction/plans) before setup. The published per-project allowances at review were 1 GB storage, 100 CU-hours and 5 GB egress. Keep scale-to-zero enabled. Avoid keepalive pings and synthetic uptime traffic.
- Stop if a provider requires payment details, credits that expire, a paid account or a paid instance. Fall back to [local staging](../aws/COSTS.md#free-deployment-plan). No purchase, custom domain, paid worker, external AI, AWS or hosted release automation is needed.

## Architecture and tradeoffs

The [Blueprint](../../render.yaml) pins one Node service to the free plan in Singapore. Render terminates HTTPS on its assigned onrender.com hostname. Next.js listens on the public service port and proxies only the existing browser routes to Express on 127.0.0.1:4000. The launcher stops the sibling process if either exits. The Next.js runtime receives no database or OAuth credentials from the launcher. The build runs with a minimal environment. There is no durable application filesystem.

Both processes share the [free instance's 512 MB](https://render.com/docs/blueprint-spec). Check actual memory before inviting anyone. If the service cannot run within the limit, suspend it and use local staging. Render's own free PostgreSQL expires after 30 days. A static host alone cannot run the existing Express and Next.js servers. A [Quick Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/do-more-with-tunnels/trycloudflare/) requires a running local host and changes the OAuth hostname between sessions.

## First release after owner approval

1. Review and merge the exact revision. Inspect the build and start scripts before trusting any branch with secrets. Keep automatic service deploys and Blueprint auto-sync disabled. Never connect an untrusted pull request to a live service. Use a separate preview database, credentials and GitHub OAuth application.
2. Create a dedicated Neon Free project near Singapore if available. From an isolated checkout of the reviewed revision run `npm ci` and `npm run db:generate -w apps/api`. In a temporary shell use a secret manager to set DATABASE_URL to the **direct** preview connection with TLS. Confirm the host, database and role before writing. Run `npm run db:migrate -w apps/api` once and clear the variable. Never run the test suite against Neon. The build and startup scripts do not migrate databases.
3. In Render review the Blueprint from main and confirm exactly one Free service with no disks or additional resources. Initial creation can deploy immediately. Supply PREVIEW_DATABASE_URL as the dedicated PostgreSQL connection using the postgresql scheme, a neon.tech hostname and sslmode=require. Use a restricted application role with access to the migrated tables. The launcher enforces strict certificate checks, a small connection limit and a connection timeout. PREVIEW_GITHUB_IDS must be comma-separated numeric GitHub account IDs without spaces. Do not enter usernames. Never commit credentials or put them in GitHub Actions.
4. Wait for /api/health to return 200. With no OAuth secrets the public page is signed out and login is disabled. Register a separate GitHub OAuth application with the exact HTTPS homepage and callback ending in /api/auth/github/callback. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET together in Render's service environment. Redeploy the reviewed revision manually. Render supplies PORT and RENDER_EXTERNAL_URL. Google login is disabled in preview mode.
5. Check HTTPS and the health route, anonymous /api/auth/session returning 401, and /api/worker/claim and /api/telemetry/logs returning 404. Exercise an invited account and an unlisted account. Verify logout, secure cookies, a disposable project write and persistence after restart. Check memory and both free dashboards. HTTP health alone does not prove database connectivity. Removing an ID and restarting denies its existing sessions. Keep the list in place.
6. Before updates, back up the database on existing encrypted storage. To stop access, suspend the service and revoke preview credentials as needed. With approval, roll back to a reviewed compatible revision or restore the matching backup to a separate empty database within free limits. Never reset a live database or upgrade to restore service.

## Local checks

After the root build and migration of an isolated local test database, keep ports 4000 and 13080 free. Run from the root with Node 22.14 or later.

```sh
node --test ops/preview/config.test.mjs
node --env-file=apps/api/.env ops/preview/smoke.mjs
```

The smoke test verifies TEST_DATABASE_URL ends in _test and checks the connected database name before starting the compiled services on loopback. CI uses the same smoke script with an isolated PostgreSQL service, synthetic origins and no provider credentials. No public deployment is performed.
