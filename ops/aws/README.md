# AWS staging

Use one dedicated Linux host for the [Compose stack](../staging/README.md). CloudFormation manages an EC2 instance, encrypted gp3 root disk, security group, SSM instance profile, Elastic IP and optional public Route 53 A record. Caddy runs on the host network and forwards HTTPS to the loopback web port. The API receives the same HTTPS origin. This is a single failure domain. It has no automatic failover or managed backups.

## Before any change

AWS deployment is deferred under the free-only policy. Use the [local deployment plan](COSTS.md#free-deployment-plan). The following cloud instructions are reference material only.

Obtain explicit owner approval for the AWS account, region, cost, network, reviewer IP, domain, deployment revision and change set. Use a dedicated staging account and role with temporary credentials. Budget for t3.large, 40 GiB gp3, public IPv4, Route 53, snapshots and transfer. Use Mumbai (ap-south-1) as a starting point for India-based users, subject to residency requirements. No region is hardcoded in the stack.

Use an existing public subnet with an internet gateway route and DNS resolution. Confirm outbound package, SSM and ACME connectivity. Supply the matching VPC and subnet IDs, a single trusted public IPv4 without /32, and the ID and name of an authoritative public Route 53 zone. Check that staging.<zone> is unused, including AAAA and CNAME records. Check CAA permits Let's Encrypt. Never use a production hostname. The example below uses reserved placeholders.

## First deployment preflight

Run from the repository root with Node 22.14+ and AWS CLI v2. Test the input format and failure cases without an AWS session.

```bash
node --env-file=ops/aws/.env.example ops/aws/preflight.mjs
node --test ops/aws/preflight.test.mjs
```

Copy ops/aws/.env.example to the ignored ops/aws/.env and replace every example with the intended target. Keep credentials outside this file. Use a temporary local AWS SSO session and select its profile with AWS_PROFILE. Existing shell variables override Node environment-file values, so use a clean shell. To check the target without writing changes run

```bash
node --env-file=ops/aws/.env ops/aws/preflight.mjs --live
```

The first-host check verifies the expected account before reading the subnet, VPC DNS support, effective default route, public zone and exact staging record. It validates the template and looks up the regional Canonical Ubuntu image. It fails on an occupied name, including an existing staging deployment. It cannot confirm public delegation, CAA policy, network ACLs, available quotas, deployment permissions or cost. Review those separately. Do not run --live in CI.

Record the intended account, region, VPC and subnet, reviewer IP, domain, reviewed UbuntuImage, revision (`git rev-parse HEAD`), monthly budget and rollback plan in the private approval request. Keep the same AMI for DNS publication. A successful check grants no permission to deploy.

## Host review

Export the same reviewed target variables in the operator shell and set UBUNTU_IMAGE to the reviewed ami- identifier. Verify the caller and prepare a change set only after approval. From the project root run

```bash
test "$(aws sts get-caller-identity --region "${AWS_REGION:?}" --query Account --output text)" = "${STAGING_ACCOUNT_ID:?}" || exit 1
aws cloudformation deploy --no-execute-changeset \
  --stack-name devorbit-staging --template-file ops/aws/staging.yaml \
  --capabilities CAPABILITY_IAM \
  --region "$AWS_REGION" --parameter-overrides UbuntuImage="${UBUNTU_IMAGE:?}" VpcId="${VPC:?}" PublicSubnetId="${SUBNET:?}" \
    ReviewerIPv4="${REVIEWER_IP:?}" ZoneId="${ZONE_ID:?}" ZoneName="${ZONE_NAME:?}" PublishDNS=no
```

Review the resolved Ubuntu AMI, IAM permissions, ports and billing before executing the reviewed change set in CloudFormation. Keep deletion protection enabled on the stack. No SSH key or inbound SSH port is needed. Use the InstanceId output in Systems Manager Session Manager. Verify cloud-init status --wait, Docker and Compose 2.24+ before proceeding. Stack creation alone does not confirm bootstrap. If initialization fails, inspect cloud-init logs and verify outbound access.

## Application and DNS

Transfer an approved git archive of the selected revision through a private operator channel. Do not store a GitHub token on the host. Install a verified Node 22 LTS distribution for the operator scripts. Use a private checkout and a privileged operator shell. Record the revision. Configure only staging OAuth credentials as described in the staging runbook.

Set STAGING_HOST to the hostname from StagingOrigin without the scheme, path or port. Use the same exports in every session. Run the secret generator only on first installation.

```bash
export STAGING_HOST=staging.example.com
export COMPOSE_FILE=compose.yaml:ops/aws/compose.yaml
node ops/staging/secrets.mjs
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 180 web
node ops/staging/smoke.mjs
docker compose run --rm --no-deps proxy caddy validate --config /etc/caddy/Caddyfile
```

For DNS cutover, prepare the same change set with PublishDNS=yes. Confirm only the intended record will be added. Reject unexpected host replacement, including changes to the resolved AMI. After explicit approval, execute and confirm the public A answer matches PublicIPv4. Start the proxy with `docker compose up -d proxy`. Port 80 stays public for HTTP-01 validation and redirects. Port 443 allows the reviewer /32 only. Keep the certificates volume private and persistent for renewals. Never use test.yaml on a real host.

From the approved IP, confirm the HTTP redirect, certificate chain, hostname, health response and denied anonymous session. From a separate network confirm HTTPS is blocked. Register the exact HTTPS callback URLs and verify login and logout with staging accounts.

```bash
curl -I "http://$STAGING_HOST/api/health"
curl --fail "https://$STAGING_HOST/api/health"
curl -i "https://$STAGING_HOST/api/auth/session"
```

## Recovery

Stop the proxy to close access immediately. Review a PublishDNS=no change set to withdraw DNS. Allow for resolver caches. Follow the staging backup and recovery procedure before replacing any host. A retained root disk still incurs charges and contains secrets. Replacements do not reattach it automatically. Verify backups, remove DNS before releasing the IP, then inventory retained volumes and snapshots before separately approving disposal.

## Verification boundary

CI runs cfn-lint, validates the public Caddy configuration, then replaces the issuer with a local CA for the disposable Compose stack. The smoke test verifies the certificate chain, redirect, health, session cookie, origin checks and machine route exclusions. No cloud account, public DNS or real provider is used.
