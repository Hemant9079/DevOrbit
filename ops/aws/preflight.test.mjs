import test from "node:test";
import assert from "node:assert/strict";
import { preflight } from "./preflight.mjs";

const config = {
  STAGING_ACCOUNT_ID: "123456789012", AWS_REGION: "ap-south-1", VPC: "vpc-12345678",
  SUBNET: "subnet-12345678", REVIEWER_IP: "1.2.3.4", ZONE_ID: "Z123", ZONE_NAME: "fixture.dev",
};

function fixture() {
  const calls = [];
  const data = {
    "sts get-caller-identity": { Account: config.STAGING_ACCOUNT_ID },
    "ec2 describe-subnets": { Subnets: [{ OwnerId: config.STAGING_ACCOUNT_ID, VpcId: config.VPC,
      State: "available", AvailableIpAddressCount: 1 }] },
    "ec2 describe-vpc-attribute": { EnableDnsSupport: { Value: true } },
    "ec2 describe-route-tables": { RouteTables: [{ Associations: [{ Main: true }],
      Routes: [{ State: "active", DestinationCidrBlock: "0.0.0.0/0", GatewayId: "igw-123" }] }] },
    "route53 get-hosted-zone": { HostedZone: { Name: "fixture.dev.", Config: { PrivateZone: false } } },
    "route53 list-resource-record-sets": [],
    "cloudformation validate-template": {},
    "ssm get-parameter": { Parameter: { Value: "ami-0123456789abcdef0" } },
  };
  function read(region, service, operation, ...args) {
    assert.equal(region, config.AWS_REGION);
    const key = service + " " + operation;
    assert.ok(Object.hasOwn(data, key), key);
    if (operation === "list-resource-record-sets") {
      assert.equal(args.at(-1), "ResourceRecordSets[?Name=='staging.fixture.dev.'].Type");
    }
    calls.push(key);
    return data[key];
  }
  return { data, calls, read };
}

test("offline checks and invalid targets make no calls", () => {
  const { calls, read } = fixture();
  preflight(config, false, read);
  for (const change of [{ ZONE_NAME: "example.test" }, { REVIEWER_IP: "10.0.0.1" },
    { REVIEWER_IP: "0.0.0.0/0" }, { VPC: "--help" }, { ZONE_NAME: "bad'.dev" }]) {
    assert.throws(() => preflight({ ...config, ...change }, true, read));
  }
  assert.deepEqual(calls, []);
});

test("wrong account stops all subsequent reads", () => {
  const { calls, read } = fixture();
  assert.throws(() => preflight({ ...config, STAGING_ACCOUNT_ID: "123456789013" }, true, read), /account/);
  assert.deepEqual(calls, ["sts get-caller-identity"]);
});

test("explicit subnet routing overrides the VPC main table", () => {
  const { data, read } = fixture();
  data["ec2 describe-route-tables"].RouteTables.push({ Associations: [{ SubnetId: config.SUBNET }], Routes: [] });
  assert.throws(() => preflight(config, true, read), /gateway/);
});

test("reject mismatched VPC, private zone and occupied records", () => {
  const { data, read } = fixture();
  assert.throws(() => preflight({ ...config, VPC: "vpc-87654321" }, true, read), /VPC/);
  const zone = data["route53 get-hosted-zone"].HostedZone;
  zone.Config.PrivateZone = true;
  assert.throws(() => preflight(config, true, read), /public hosted zone/);
  zone.Config.PrivateZone = false;
  data["route53 list-resource-record-sets"].push("AAAA");
  assert.throws(() => preflight(config, true, read), /already in use/);
});

test("successful first-host checks return the image for review using only fixture reads", () => {
  const { calls, data, read } = fixture();
  assert.equal(preflight(config, true, read), "ami-0123456789abcdef0");
  assert.deepEqual(calls, Object.keys(data));
});
