# Free local staging and AWS cost comparison

**Monthly spending limit of $0 for new services and software.** Use existing hardware and the local workflow below. Do not provision AWS, purchase a domain, start a trial that converts to billing or rely on expiring credits. Existing electricity, hardware and internet costs are outside this comparison. Local staging is private to this machine and only available while it runs.

## Free deployment plan

| Potential charge | Free alternative |
| --- | --- |
| EC2, EBS and managed database | Run Node.js, Next.js, Express and PostgreSQL directly on the existing computer. No Docker Desktop license or cloud server is needed. |
| Elastic IP, domain, Route 53 and traffic | Use 127.0.0.1 and loopback HTTP. For local TLS testing, use [Caddy local HTTPS](https://caddyserver.com/docs/automatic-https#local-https) with a local trust root on the test machine only. This does not validate public DNS or public certificates. |
| EBS snapshots | Use PostgreSQL pg_dump with a custom archive on existing encrypted storage. Restore with pg_restore to a separate empty database. A copy on the same disk cannot protect against disk loss. |
| Metered CI runners | Run the checks below locally. Skip hosted push and PR checks with [skip ci] when free execution is unconfirmed. Keep required reviews in place. |
| Paid AI, alerts and logs | Leave external provider keys unset. Use local application logs, health checks and manual troubleshooting. |

1. **Isolate the installation.** Use a separate checkout of a reviewed revision and follow [local setup](../../README.md#local-development). Use a dedicated local staging database and a separate empty database ending in _test. Keep credentials in ignored files. Leave optional external integrations disabled. Stop development servers before using the same ports.
2. **Verify locally.** After installing dependencies, generating Prisma and applying migrations, run the following from the repository root. Stop if a check fails.

```sh
npm run lint
npm run typecheck
npm test
node --test ops/aws/preflight.test.mjs
npm run build
```

3. **Run the production builds.** Start `npm start -w apps/api` and `npm start -w apps/web` in separate terminals. Check http://127.0.0.1:3000/ and http://127.0.0.1:3000/api/health for HTTP 200. An anonymous /api/auth/session should return 401. Sign-in requires a separately configured no-cost OAuth provider. Never bypass authentication.
4. **Recover safely.** Before any data-bearing upgrade, test a backup restore and record the previous revision. Stop both servers with Ctrl+C. If recovery is needed, use the prior revision with a compatible database or a separately restored backup. Preserve the original database.

## AWS comparison only

Public rates checked on 18 December 2026. The [template](staging.yaml) uses one shared-tenancy Linux On-Demand t3.large, one encrypted gp3 root volume and one Elastic IP. PostgreSQL, the application and Caddy share the host. Assume an existing VPC, public subnet, registered domain and public hosted zone. These figures are incremental USD estimates for a 730-hour month. They exclude tax, currency conversion, discounts and credits.

| Item | Usage and unit rate | Monthly USD |
| --- | --- | ---: |
| EC2 Linux | 730 hours × $0.0896 | 65.41 |
| gp3 storage | 40 GiB × $0.0912 at baseline performance | 3.65 |
| Public IPv4 | 730 hours × $0.005 | 3.65 |
| Standard Route 53 queries | 100,000 × $0.40 per million | 0.04 |
| Internet egress | 10 GB with at least 10 GB of shared allowance remaining | 0.00 |
| **Current stack** | **No snapshot automation** | **72.75** |
| Proposed recovery allowance | 40 GB-month of stored standard EBS snapshot data × $0.05 | 2.00 |
| **Planning total** | **Including recovery allowance** | **74.75** |

The $2 line is a planning assumption, not a backup policy. Snapshot storage depends on written and changed blocks and retention. Budget separately for logical backup storage and temporary restore hosts before approving recovery drills. The template has no load balancer, NAT gateway, managed database, paid monitoring or paid certificate service.

| Scenario | Assumptions relative to the planning total | Monthly USD |
| --- | --- | ---: |
| Weekday review | 22 days × 8 hours of compute, keep disk, IP, DNS and snapshot assumptions | 25.11 |
| Always on | 730 compute hours | 74.75 |
| Higher usage | Always on, 100 **billable** GB outbound, 20 surplus T3 vCPU-hours, 1 million DNS queries and 80 GB-month of snapshots | 89.04 |

The weekday option saves about $49.64 monthly. No scheduler is installed. Stop and start only under an approved operating schedule. The site, OAuth callbacks and probes will be unavailable while stopped. Check the proxy, database, TLS and health after restart. Stopping EC2 keeps the disk and allocated IP billable. A full month of those two alone costs about $7.30.

## Repricing

Use unrounded values and round the final total to cents. For these usage tiers, multiply running hours by 0.0896, add 40 × 0.0912 for storage, allocated IP hours × 0.005, standard queries in millions × 0.40, stored snapshot GB-month × 0.05, billable internet GB × 0.1093 and billed surplus Linux T3 vCPU-hours × 0.05. If the shared internet allowance is exhausted, 10 GB adds $1.09. A new standard public zone would add $0.50 per month at the first tier, plus any separate domain registration. Recheck prices before approval and after any region, instance, disk or network change.

- [AWS Mumbai EC2 price list (CSV)](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/ap-south-1/index.csv) — Linux compute SKU RUWAU5N3UGGM4SSN, gp3 D7RMW443YWTMZ4V5, snapshots VDPTV7U529CYAXWY and surplus CPU 5RRQXHC75S8T8U4F. [EBS pricing](https://aws.amazon.com/ebs/pricing/) explains baseline performance.
- [Public IPv4 pricing](https://aws.amazon.com/vpc/pricing/) covers both allocated idle and in-use addresses. [Route 53 pricing](https://aws.amazon.com/route53/pricing/) covers zones and standard queries.
- [EC2 On-Demand pricing](https://aws.amazon.com/ec2/pricing/on-demand/) describes the shared 100 GB internet allowance. [AWS Mumbai transfer catalog (CSV)](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/ap-south-1/index.csv) lists the first paid tier under UKQ34C8EAAJUUK8Q.

## Deferred AWS deployment plan

These steps are blocked under the free-only policy. They require a change in policy and explicit owner authorization before any infrastructure action.

1. **Confirm the target.** Select a staging-only account and temporary SSO role, reviewer IPv4, public subnet and authoritative zone. Run the [first deployment preflight](README.md#first-deployment-preflight) after authorization. Verify delegation, CAA, quotas, access controls and available shared transfer allowance separately. Stop on any mismatch.
2. **Review spending.** Present the target, reviewed AMI, exact merged revision, operating hours, expected monthly spend, recovery costs and rollback owner. Alerts do not cap charges. No paid budget is approved.
3. **Review the host change set.** Follow [host review](README.md#host-review) with PublishDNS=no. Reject unexpected replacements or public ports. Obtain owner sign-off on the exact change set before execution. Confirm the Elastic IP, encrypted storage, Session Manager access, cloud-init and Docker. Leave DNS off on failure.
4. **Stage privately.** After deployment approval, transfer the approved revision, configure staging-only credentials, migrate and run the [Compose checks](README.md#application-and-dns). Verify the web port is loopback-only and machine routes remain private. Confirm a recoverable backup before adding persistent data.
5. **Approve DNS separately.** Keep the AMI and host fixed. Review the record-only change and obtain approval before publication. Verify the A answer, HTTP redirect, trusted certificate, HTTPS access restriction, health, denied anonymous session and OAuth login/logout. Record pass or failure for each.
6. **Review or roll back.** Check actual spend after 24 hours and seven days. Investigate surplus CPU, egress and retained storage if forecast exceeds budget. On failure, stop the proxy under the approved rollback plan, withdraw DNS with approval and follow [recovery](README.md#recovery). Verify DNS withdrawal before releasing the IP. Retained root volumes and snapshots need a separate retention or disposal decision.
