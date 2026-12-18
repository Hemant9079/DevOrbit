# DevOrbit staging cost and deployment plan

**Proposed monthly budget of USD 90 before tax** for Mumbai (ap-south-1). Start with an always-on host during the first week to verify HTTPS renewal readiness, OAuth, backups and availability. Review usage after seven days. Switch to scheduled hours only if reviewers accept downtime. No AWS spend or deployment is authorized by this plan.

## Monthly estimate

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

## Deployment decisions and acceptance checks

1. **Confirm the target.** Select a staging-only account and temporary SSO role, reviewer IPv4, public subnet and authoritative zone. Run the [first deployment preflight](README.md#first-deployment-preflight) after authorization. Verify delegation, CAA, quotas, access controls and available shared transfer allowance separately. Stop on any mismatch.
2. **Request approval before spending.** Present the target, reviewed AMI, exact merged revision, operating hours, expected monthly spend, recovery costs and rollback owner. Propose monthly cost notifications at $72 actual and $90 forecast for staging. Alerts do not cap charges. Obtain explicit approval before preparing a change set, creating resources or enabling paid alerts.
3. **Review the host change set.** Follow [host review](README.md#host-review) with PublishDNS=no. Reject unexpected replacements or public ports. Obtain owner sign-off on the exact change set before execution. Confirm the Elastic IP, encrypted storage, Session Manager access, cloud-init and Docker. Leave DNS off on failure.
4. **Stage privately.** After deployment approval, transfer the approved revision, configure staging-only credentials, migrate and run the [Compose checks](README.md#application-and-dns). Verify the web port is loopback-only and machine routes remain private. Confirm a recoverable backup before adding persistent data.
5. **Approve DNS separately.** Keep the AMI and host fixed. Review the record-only change and obtain approval before publication. Verify the A answer, HTTP redirect, trusted certificate, HTTPS access restriction, health, denied anonymous session and OAuth login/logout. Record pass or failure for each.
6. **Review or roll back.** Check actual spend after 24 hours and seven days. Investigate surplus CPU, egress and retained storage if forecast exceeds budget. On failure, stop the proxy under the approved rollback plan, withdraw DNS with approval and follow [recovery](README.md#recovery). Verify DNS withdrawal before releasing the IP. Retained root volumes and snapshots need a separate retention or disposal decision.
