import { execFileSync } from "node:child_process";
import { isIPv4 } from "node:net";
import { pathToFileURL } from "node:url";

function requireCheck(ok, message) {
  if (!ok) throw new Error(message);
}

function readAws(region, service, operation, ...args) {
  try {
    return JSON.parse(execFileSync("aws", [
      service, operation, ...args, "--region", region, "--output", "json", "--no-cli-pager",
    ], {
      encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, AWS_CLI_AUTO_PROMPT: "off" },
    }));
  } catch {
    throw new Error(`AWS ${service} ${operation} failed. Check your session, region and read permissions.`);
  }
}

export function preflight(env, live = false, read = readAws) {
  const { STAGING_ACCOUNT_ID: account, AWS_REGION: region, VPC: vpc, SUBNET: subnet,
    REVIEWER_IP: ip, ZONE_ID: zone, ZONE_NAME: name } = env;
  requireCheck(/^\d{12}$/.test(account), "Expected a 12-digit STAGING_ACCOUNT_ID");
  requireCheck(/^[a-z]{2}-[a-z]+-\d+$/.test(region), "Invalid AWS_REGION");
  requireCheck(/^vpc-([a-f0-9]{8}|[a-f0-9]{17})$/.test(vpc), "Invalid VPC");
  requireCheck(/^subnet-([a-f0-9]{8}|[a-f0-9]{17})$/.test(subnet), "Invalid SUBNET");
  requireCheck(/^Z[A-Z0-9]{1,31}$/.test(zone), "Invalid ZONE_ID");
  requireCheck(name?.length <= 245 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name),
    "Expected a lowercase ZONE_NAME without a trailing dot");
  requireCheck(isIPv4(ip), "Provide a single REVIEWER_IP without a CIDR suffix");
  if (!live) return;

  requireCheck(account !== "000000000000" && !/(^|\.)(test|invalid|localhost|example|example\.(com|net|org))$/.test(name),
    "Replace the example account and domain before live checks");
  const [a,b,c] = ip.split(".").map(Number);
  requireCheck(!(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || (b === 0 && [0,2].includes(c)))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)), "Expected a public reviewer IPv4");

  const aws = read.bind(null, region);
  requireCheck(aws("sts", "get-caller-identity").Account === account, "Unexpected AWS account");
  const network = aws("ec2", "describe-subnets", "--subnet-ids", subnet).Subnets[0];
  requireCheck(network?.VpcId === vpc && network.OwnerId === account &&
    network.State === "available" && network.AvailableIpAddressCount > 0, "Subnet unavailable or wrong VPC or owner");
  requireCheck(aws("ec2", "describe-vpc-attribute", "--vpc-id", vpc, "--attribute", "enableDnsSupport")
    .EnableDnsSupport.Value, "VPC DNS support is disabled");
  const tables = aws("ec2", "describe-route-tables", "--filters", "Name=vpc-id,Values=" + vpc).RouteTables;
  const table = tables.find(t => t.Associations.some(x => x.SubnetId === subnet)) ??
    tables.find(t => t.Associations.some(x => x.Main));
  requireCheck(table?.Routes.some(r => r.DestinationCidrBlock === "0.0.0.0/0" &&
    r.State === "active" && r.GatewayId?.startsWith("igw-")), "No active default internet gateway route");

  const hosted = aws("route53", "get-hosted-zone", "--id", zone).HostedZone;
  requireCheck(hosted.Config?.PrivateZone === false && hosted.Name.toLowerCase() === name + ".",
    "Expected the matching public hosted zone");
  const matches = aws("route53", "list-resource-record-sets", "--hosted-zone-id", zone,
    "--query", `ResourceRecordSets[?Name=='staging.${name}.'].Type`);
  requireCheck(Array.isArray(matches) && matches.length === 0, "Staging DNS name already in use");
  aws("cloudformation", "validate-template", "--template-body", "file://ops/aws/staging.yaml");
  const image = aws("ssm", "get-parameter", "--name",
    "/aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id").Parameter.Value;
  requireCheck(/^ami-[a-f0-9]{17}$/.test(image), "Invalid Ubuntu image ID");
  return image;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    requireCheck(!args.length || (args.length === 1 && args[0] === "--live"), "Only --live is supported");
    const image = preflight(process.env, args.length === 1);
    console.log(image ? `Read-only checks passed. Review UbuntuImage=${image}. DNS publication stays off.`
      : "Input format passed. No AWS checks performed.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
