import { App, Stack, Token } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { Instance, InstanceType, MachineImage, Vpc } from "aws-cdk-lib/aws-ec2";
import { Key } from "aws-cdk-lib/aws-kms";
import { HostedZone, IHostedZone } from "aws-cdk-lib/aws-route53";
import { Bucket } from "aws-cdk-lib/aws-s3";
import {
  CertbotAddOn,
  CertbotAddOnProps,
  CertbotAuthenticator,
  CertbotAuthenticatorConfig,
  ICertbotAuthenticator,
} from "../../../src/configuration/addons";

/**
 * The add-on properties for a single certificate.
 */
type SingleProps = Omit<CertbotAddOnProps, "certificates"> & {
  authenticator: ICertbotAuthenticator;
};

/**
 * Creates an add-on with a single certificate.
 */
function create(
  domains: string[],
  { authenticator, ...props }: SingleProps
): CertbotAddOn {
  return new CertbotAddOn({
    ...props,
    certificates: [{ domains, authenticator }],
  });
}
import { Starter } from "../../../src/configuration/starter";

const HOOKS = "/etc/letsencrypt/renewal-hooks/deploy";

describe("CertbotAddOn", () => {
  let app: App;
  let stack: Stack;
  let instance: Instance;
  let starter: Starter;
  let zone: IHostedZone;

  /**
   * A custom authenticator that records what `bind` received.
   */
  class RecordingAuthenticator implements ICertbotAuthenticator {
    public starter?: Starter;
    public domains?: string[];

    public bind(s: Starter, domains: string[]): CertbotAuthenticatorConfig {
      this.starter = s;
      this.domains = domains;
      return {
        arguments: ["--dns-example", "--dns-example-credentials", "/run/a b"],
        setupCommands: ["echo custom setup"],
      };
    }
  }

  beforeEach(() => {
    app = new App();
    stack = new Stack(app, "Stack", {
      env: { account: "123456789012", region: "us-east-1" },
    });
    instance = new Instance(stack, "Instance", {
      vpc: new Vpc(stack, "VPC"),
      instanceType: new InstanceType("t4g.small"),
      machineImage: MachineImage.latestAmazonLinux2023(),
    });
    starter = Starter.forInstance(instance);
    zone = HostedZone.fromHostedZoneAttributes(stack, "Zone", {
      hostedZoneId: "Z123",
      zoneName: "example.com",
    });
  });

  afterEach(() => {
    // @ts-ignore: TS2322
    app = undefined;
    // @ts-ignore: TS2322
    stack = undefined;
    // @ts-ignore: TS2322
    instance = undefined;
    // @ts-ignore: TS2322
    starter = undefined;
    // @ts-ignore: TS2322
    zone = undefined;
  });

  function render(domains: string[], props: SingleProps): string[] {
    return renderAll(create(domains, props));
  }

  function renderAll(addOn: CertbotAddOn): string[] {
    starter.withAddOns(addOn);
    return stack.resolve(starter.orderedLines) as string[];
  }

  function statements(): any[] {
    const policies =
      Template.fromStack(stack).findResources("AWS::IAM::Policy");
    return Object.values(policies).flatMap(
      (p: any) => p.Properties.PolicyDocument.Statement
    );
  }

  describe("#constructor", () => {
    const authenticator = CertbotAuthenticator.standalone();

    test.each([
      [[], /Each certificate needs at least one domain/],
      [["example.com", "EXAMPLE.com"], /Duplicate domain: example.com/],
      [["localhost"], /Invalid domain/],
      [["exa mple.com"], /Invalid domain/],
      [["-example.com"], /Invalid domain/],
      [["*.*.example.com"], /Invalid domain/],
      [["example.com;rm"], /Invalid domain/],
      [[`${"a".repeat(63)}.`.repeat(4) + "com"], /Invalid domain/],
    ])("throws for the domains %j", (domains, message) => {
      expect(() => create(domains, { authenticator })).toThrow(message);
    });

    test("throws without certificates", () => {
      expect(() => new CertbotAddOn({ certificates: [] })).toThrow(
        /At least one certificate/
      );
    });

    test.each([
      [
        [["example.com"], ["www.example.com", "EXAMPLE.com"]],
        /Duplicate domain: example.com/,
      ],
      [
        [["*.example.com"], ["example.com"]],
        /Duplicate certificate name: example.com/,
      ],
    ])("throws for the certificates %j", (domainLists, message) => {
      expect(
        () =>
          new CertbotAddOn({
            certificates: domainLists.map((domains) => ({
              domains,
              authenticator,
            })),
          })
      ).toThrow(message);
    });

    test("accepts a wildcard domain and a token", () => {
      const token = Token.asString({ Ref: "Domain" });
      expect(() =>
        create(["*.example.com", token], { authenticator })
      ).not.toThrow();
    });

    test.each(['ops"@example.com', "$ops@example.com", "ops@example.com\n"])(
      "throws for the email %j",
      (email) => {
        expect(() => create(["example.com"], { authenticator, email })).toThrow(
          /Email contains an unsafe character/
        );
      }
    );

    test.each([
      ["/backup.tar.gz", /must not be empty or start with/],
      ["", /must not be empty or start with/],
      ["backup$.tar.gz", /unsafe character/],
    ])("throws for the backup key %j", (key, message) => {
      const bucket = new Bucket(stack, "Bucket");
      expect(() =>
        create(["example.com"], {
          authenticator,
          backup: { bucket, key },
        })
      ).toThrow(message);
    });

    test("throws for more than 999 deploy commands", () => {
      const deployCommands = new Array(1000).fill("true");
      expect(() =>
        create(["example.com"], { authenticator, deployCommands })
      ).toThrow(/At most 999/);
    });

    test("throws for a deploy command line equal to the heredoc delimiter", () => {
      const deployCommands = ["echo a\nEND_OF_FILE\necho b"];
      expect(() =>
        create(["example.com"], { authenticator, deployCommands })
      ).toThrow(/END_OF_FILE/);
    });
  });

  describe("setup script", () => {
    test("runs in a subshell at priority 4 and writes the marker last", () => {
      const lines = render(["www.example.com"], {
        authenticator: CertbotAuthenticator.route53(zone),
      });
      const end = lines.indexOf(') || echo "Unable to set up Certbot" >&2');
      expect(lines[0]).toBe("(");
      expect(lines[end - 1]).toBe("  touch /run/shady-island-certbot.ready");
    });

    test("registers without an email by default", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.route53(zone),
      });
      expect(lines).toContain(
        "    certbot register --non-interactive --agree-tos --no-eff-email --register-unsafely-without-email || exit 1"
      );
    });

    test("registers with an email", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.route53(zone),
        email: "o'ps@example.com",
      });
      expect(lines).toContain(
        "    certbot register --non-interactive --agree-tos --no-eff-email -m 'o'\\''ps@example.com' || exit 1"
      );
    });

    test("restores under umask 0077 and runs setup commands under 0022", () => {
      const bucket = Bucket.fromBucketName(stack, "Bucket", "certs");
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.webroot("/var/www/html"),
        backup: { bucket },
      });
      const restrictive = lines.indexOf("  umask 0077");
      const list = lines.findIndex((l) => l.includes("list-objects-v2"));
      const permissive = lines.indexOf("  umask 0022");
      const mkdir = lines.indexOf("  mkdir -p '/var/www/html' || exit 1");
      expect(restrictive).toBeLessThan(list);
      expect(list).toBeLessThan(permissive);
      expect(permissive).toBeLessThan(mkdir);
    });

    test("lists the exact backup key, and exits if the listing fails", () => {
      const bucket = Bucket.fromBucketName(stack, "Bucket", "certs");
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        backup: { bucket, key: "le/www.tar.gz" },
      });
      expect(lines).toContain(
        "  found=$(aws --region us-east-1 s3api list-objects-v2 --bucket 'certs' --prefix 'le/www.tar.gz' --query 'Contents[?Key==`\"le/www.tar.gz\"`].Key' --output text) || exit 1"
      );
      expect(lines).toContain(
        '    aws --region us-east-1 s3 cp --only-show-errors \'s3://certs/le/www.tar.gz\' "$archive" || { rm -f "$archive"; exit 1; }'
      );
    });

    test("doesn't restore without a backup", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      expect(lines.join("\n")).not.toContain("aws ");
    });

    test("uses a custom priority", () => {
      starter.addScript(5, "echo five");
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        setupPriority: 6,
      });
      expect(lines.indexOf("echo five")).toBeLessThan(lines.indexOf("("));
    });
  });

  describe("hooks", () => {
    test("removes old hooks, then writes one file per deploy command", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        deployCommands: ["echo one", "echo two"],
      });
      const remove = lines.indexOf(
        `rm -f ${HOOKS}/10-shady-island-run-* ${HOOKS}/90-shady-island-backup`
      );
      const first = lines.indexOf(
        `cat << 'END_OF_FILE' > "${HOOKS}/10-shady-island-run-001"`
      );
      const second = lines.indexOf(
        `cat << 'END_OF_FILE' > "${HOOKS}/10-shady-island-run-002"`
      );
      expect(remove).toBeGreaterThan(0);
      expect(remove).toBeLessThan(first);
      expect(lines.slice(first + 1, first + 5)).toStrictEqual([
        "#!/bin/sh",
        "set -eu",
        "echo one",
        "END_OF_FILE",
      ]);
      expect(lines).toContain(`chmod 0700 ${HOOKS}/10-shady-island-run-002`);
      expect(first).toBeLessThan(second);
    });

    test("are written after the setup subshell", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        deployCommands: ["echo one"],
      });
      const end = lines.findIndex((l) => l.startsWith(") || echo"));
      const hook = lines.findIndex((l) =>
        l.includes("10-shady-island-run-001")
      );
      expect(end).toBeLessThan(hook);
    });

    test("writes the backup hook with a backup", () => {
      const bucket = Bucket.fromBucketName(stack, "Bucket", "certs");
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        backup: { bucket },
      });
      const start = lines.indexOf(
        `cat << 'END_OF_FILE' > "${HOOKS}/90-shady-island-backup"`
      );
      expect(lines.slice(start + 1, start + 9)).toStrictEqual([
        "#!/bin/sh",
        "set -eu",
        "umask 0077",
        "archive=$(mktemp)",
        `trap 'rm -f "$archive"' EXIT`,
        'tar -czf "$archive" -C /etc letsencrypt',
        "aws --region us-east-1 s3 cp --only-show-errors \"$archive\" 's3://certs/letsencrypt/backup.tar.gz'",
        "END_OF_FILE",
      ]);
    });

    test("writes no hook files without commands or a backup", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      expect(lines.join("\n")).not.toContain("cat <<");
    });
  });

  describe("issue script", () => {
    test("checks the marker, then issues with the certificate name", () => {
      const lines = render(["*.example.com", "example.com"], {
        authenticator: CertbotAuthenticator.route53(zone),
      });
      const start = lines.lastIndexOf("(");
      expect(lines.slice(start + 1, start + 5)).toStrictEqual([
        "  if [ ! -e /run/shady-island-certbot.ready ]; then",
        '    echo "Certbot setup did not finish; not requesting a certificate" >&2',
        "    exit 1",
        "  fi",
      ]);
      expect(lines).toContain(
        "  if ! certbot certonly --non-interactive --keep-until-expiring --renew-with-new-domains --cert-name 'example.com' -d '*.example.com' -d 'example.com' '--dns-route53'; then"
      );
      expect(lines).toContain(
        "  export RENEWED_LINEAGE='/etc/letsencrypt/live/example.com'"
      );
      expect(lines).toContain(
        "  export RENEWED_DOMAINS='*.example.com example.com'"
      );
      expect(lines[lines.length - 1]).toBe(
        ') || echo "Unable to issue or deploy the certificate for example.com" >&2'
      );
    });

    test("uses the webroot arguments", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.webroot("/var/www/html"),
      });
      expect(lines).toContain(
        "  if ! certbot certonly --non-interactive --keep-until-expiring --renew-with-new-domains --cert-name 'example.com' -d 'example.com' '--webroot' '-w' '/var/www/html'; then"
      );
    });

    test("uses the standalone argument", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      expect(lines.join("\n")).toContain("-d 'example.com' '--standalone'");
    });

    test("uses a custom authenticator's arguments and setup commands", () => {
      const authenticator = new RecordingAuthenticator();
      const lines = render(["Example.com", "www.example.com"], {
        authenticator,
      });
      expect(authenticator.starter).toBe(starter);
      expect(authenticator.domains).toStrictEqual([
        "example.com",
        "www.example.com",
      ]);
      expect(lines).toContain("  echo custom setup");
      expect(lines.join("\n")).toContain(
        "'--dns-example' '--dns-example-credentials' '/run/a b'; then"
      );
    });

    test("runs the deploy hooks for new and restored certificates", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        deployCommands: ["echo one"],
      });
      const loop = lines.indexOf(
        `  for hook in ${HOOKS}/10-shady-island-run-*; do`
      );
      expect(loop).toBeGreaterThan(
        lines.indexOf("  fi", lines.lastIndexOf("(") + 5)
      );
      expect(lines[loop + 2]).toBe(
        '    "$hook" || echo "Deploy hook $hook failed" >&2'
      );
    });

    test("keeps using a restored certificate if updating it fails", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      const file = "'/etc/letsencrypt/live/example.com/cert.pem'";
      const start = lines.indexOf(`  previous=$(readlink ${file})`);
      expect(start).toBeGreaterThan(0);
      expect(lines.slice(start + 2, start + 6)).toStrictEqual([
        `    [ -e ${file} ] || exit 1`,
        '    echo "Unable to update the certificate for example.com; using the existing one" >&2',
        `    RENEWED_DOMAINS=$(openssl x509 -in ${file} -noout -text | grep -o 'DNS:[^, ]*' | cut -d : -f 2 | paste -s -d ' ' -)`,
        "  fi",
      ]);
    });

    test("doesn't run deploy hooks without commands", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      expect(lines.join("\n")).not.toContain("for hook");
    });

    test("backs up only a newly issued certificate", () => {
      const bucket = new Bucket(stack, "Bucket");
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        backup: { bucket },
      });
      const check = lines.indexOf(
        `  if [ "$(readlink '/etc/letsencrypt/live/example.com/cert.pem')" != "$previous" ]; then`
      );
      expect(check).toBeGreaterThan(0);
      expect(lines[check + 1]).toBe(
        `    ${HOOKS}/90-shady-island-backup || exit 1`
      );
    });

    test("doesn't back up without a backup", () => {
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      expect(lines.join("\n")).not.toContain("90-shady-island-backup ||");
    });

    test("uses a custom priority", () => {
      starter.addScript(10, "echo ten");
      const lines = render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        issuePriority: 9,
      });
      expect(lines.lastIndexOf("(")).toBeLessThan(lines.indexOf("echo ten"));
    });
  });

  describe("several certificates", () => {
    test("issue each in its own subshell, in order", () => {
      const lines = renderAll(
        new CertbotAddOn({
          certificates: [
            {
              domains: ["example.com", "*.example.com"],
              authenticator: CertbotAuthenticator.route53(zone),
            },
            {
              domains: ["old-brand.org"],
              authenticator: CertbotAuthenticator.webroot("/var/www/acme"),
            },
          ],
          deployCommands: ["echo one"],
        })
      );
      const markers = lines.filter(
        (l) => l === "  if [ ! -e /run/shady-island-certbot.ready ]; then"
      );
      const first = lines.indexOf(
        "  if ! certbot certonly --non-interactive --keep-until-expiring --renew-with-new-domains --cert-name 'example.com' -d 'example.com' -d '*.example.com' '--dns-route53'; then"
      );
      const firstEnd = lines.indexOf(
        ') || echo "Unable to issue or deploy the certificate for example.com" >&2'
      );
      const second = lines.indexOf(
        "  if ! certbot certonly --non-interactive --keep-until-expiring --renew-with-new-domains --cert-name 'old-brand.org' -d 'old-brand.org' '--webroot' '-w' '/var/www/acme'; then"
      );
      expect(markers).toHaveLength(2);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThan(firstEnd);
      expect(firstEnd).toBeLessThan(second);
      expect(
        lines.indexOf(
          "  export RENEWED_LINEAGE='/etc/letsencrypt/live/old-brand.org'"
        )
      ).toBeGreaterThan(firstEnd);
      expect(lines).toContain("  export RENEWED_DOMAINS='old-brand.org'");
      expect(
        lines.filter(
          (l) => l === `  for hook in ${HOOKS}/10-shady-island-run-*; do`
        )
      ).toHaveLength(2);
      expect(lines[lines.length - 1]).toBe(
        ') || echo "Unable to issue or deploy the certificate for old-brand.org" >&2'
      );
    });

    test("run every authenticator's setup commands, in order", () => {
      const lines = renderAll(
        new CertbotAddOn({
          certificates: [
            {
              domains: ["example.com"],
              authenticator: CertbotAuthenticator.webroot("/var/www/a"),
            },
            {
              domains: ["example.org"],
              authenticator: CertbotAuthenticator.webroot("/var/www/b"),
            },
          ],
        })
      );
      const a = lines.indexOf("  mkdir -p '/var/www/a' || exit 1");
      const b = lines.indexOf("  mkdir -p '/var/www/b' || exit 1");
      expect(a).toBeGreaterThan(0);
      expect(a).toBeLessThan(b);
    });

    test("write the hooks once", () => {
      const bucket = Bucket.fromBucketName(stack, "Bucket", "certs");
      const lines = renderAll(
        new CertbotAddOn({
          certificates: [
            {
              domains: ["example.com"],
              authenticator: CertbotAuthenticator.standalone(),
            },
            {
              domains: ["example.org"],
              authenticator: CertbotAuthenticator.standalone(),
            },
          ],
          backup: { bucket },
          deployCommands: ["echo one"],
        })
      );
      const writes = lines.filter((l) => l.startsWith("cat << 'END_OF_FILE'"));
      expect(writes).toHaveLength(2);
      expect(
        lines.filter(
          (l) => l === `    ${HOOKS}/90-shady-island-backup || exit 1`
        )
      ).toHaveLength(2);
    });

    test("grant each Route 53 certificate only its own records", () => {
      const other = HostedZone.fromHostedZoneAttributes(stack, "Other", {
        hostedZoneId: "Z456",
        zoneName: "example.org",
      });
      renderAll(
        new CertbotAddOn({
          certificates: [
            {
              domains: ["example.com"],
              authenticator: CertbotAuthenticator.route53(zone),
            },
            {
              domains: ["example.org"],
              authenticator: CertbotAuthenticator.route53(other),
            },
          ],
        })
      );
      const names = statements()
        .filter((s) => s.Action === "route53:ChangeResourceRecordSets")
        .map((s) => [
          JSON.stringify(s.Resource).match(/Z\d+/)?.[0],
          s.Condition["ForAllValues:StringEquals"][
            "route53:ChangeResourceRecordSetsNormalizedRecordNames"
          ],
        ]);
      expect(names).toEqual([
        ["Z123", ["_acme-challenge.example.com"]],
        ["Z456", ["_acme-challenge.example.org"]],
      ]);
    });
  });

  describe("CertbotAuthenticator", () => {
    test.each([
      ["webroot", () => CertbotAuthenticator.webroot("/var/www")],
      ["standalone", () => CertbotAuthenticator.standalone()],
    ])("%s throws for wildcard domains", (_name, factory) => {
      expect(() =>
        render(["*.example.com"], { authenticator: factory() })
      ).toThrow(/doesn't support wildcard domains: \*\.example\.com/);
    });

    test.each([
      ["var/www", /must be absolute/],
      ["/var/$www", /unsafe character/],
    ])("webroot throws for the path %j", (path, message) => {
      expect(() =>
        render(["example.com"], {
          authenticator: CertbotAuthenticator.webroot(path),
        })
      ).toThrow(message);
    });

    test("standalone opens TCP 80 to IPv4 and IPv6 by default", () => {
      render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
      });
      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::EC2::SecurityGroup", {
        SecurityGroupIngress: Match.arrayWith([
          Match.objectLike({ CidrIp: "0.0.0.0/0", FromPort: 80, ToPort: 80 }),
          Match.objectLike({ CidrIpv6: "::/0", FromPort: 80, ToPort: 80 }),
        ]),
      });
    });

    test.each([
      [
        "standalone without ingress",
        () => CertbotAuthenticator.standalone({ openIngress: false }),
      ],
      ["webroot", () => CertbotAuthenticator.webroot("/var/www")],
    ])("%s opens no ports", (_name, factory) => {
      render(["example.com"], { authenticator: factory() });
      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::EC2::SecurityGroup", {
        SecurityGroupIngress: Match.absent(),
      });
    });

    test("route53 throws for a domain outside the zone", () => {
      expect(() =>
        render(["example.com", "example.org"], {
          authenticator: CertbotAuthenticator.route53(zone),
        })
      ).toThrow(/example.org is not in the hosted zone example.com/);
    });

    test("route53 doesn't check domains when the zone name is a token", () => {
      const created = new HostedZone(stack, "Created", {
        zoneName: Token.asString({ Ref: "ZoneName" }),
      });
      expect(() =>
        render(["example.org"], {
          authenticator: CertbotAuthenticator.route53(created),
        })
      ).not.toThrow();
    });

    test("route53 leaves token domains intact in the grant", () => {
      const domain = Token.asString({ Ref: "Domain" });
      render([domain, `*.${domain}`], {
        authenticator: CertbotAuthenticator.route53(zone),
      });
      const grant = statements().find(
        (s) => s.Action === "route53:ChangeResourceRecordSets"
      );
      expect(
        grant.Condition["ForAllValues:StringEquals"][
          "route53:ChangeResourceRecordSetsNormalizedRecordNames"
        ]
      ).toStrictEqual([
        { "Fn::Join": ["", ["_acme-challenge.", { Ref: "Domain" }]] },
      ]);
    });

    test("route53 grants TXT changes only for the challenge records", () => {
      render(["*.example.com", "example.com", "www.example.com"], {
        authenticator: CertbotAuthenticator.route53(zone),
      });
      expect(statements()).toEqual(
        expect.arrayContaining([
          {
            Action: "route53:ChangeResourceRecordSets",
            Effect: "Allow",
            Resource: {
              "Fn::Join": [
                "",
                [
                  "arn:",
                  { Ref: "AWS::Partition" },
                  ":route53:::hostedzone/Z123",
                ],
              ],
            },
            Condition: {
              "ForAllValues:StringEquals": {
                "route53:ChangeResourceRecordSetsNormalizedRecordNames": [
                  "_acme-challenge.example.com",
                  "_acme-challenge.www.example.com",
                ],
                "route53:ChangeResourceRecordSetsRecordTypes": ["TXT"],
                "route53:ChangeResourceRecordSetsActions": ["UPSERT", "DELETE"],
              },
            },
          },
          {
            Action: ["route53:ListHostedZones", "route53:GetChange"],
            Effect: "Allow",
            Resource: "*",
          },
        ])
      );
    });

    test.each([
      ["webroot", () => CertbotAuthenticator.webroot("/var/www")],
      ["standalone", () => CertbotAuthenticator.standalone()],
    ])("%s adds no Route 53 or S3 statements", (_name, factory) => {
      render(["example.com"], { authenticator: factory() });
      const actions = JSON.stringify(statements());
      expect(actions).not.toMatch(/route53:|s3:/);
    });
  });

  describe("grants", () => {
    test("limit S3 access to the backup key", () => {
      const bucket = new Bucket(stack, "Bucket");
      render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        backup: { bucket, key: "le/backup.tar.gz" },
      });
      const all = statements();
      expect(all).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            Action: "s3:GetObject",
            Resource: {
              "Fn::Join": ["", [expect.anything(), "/le/backup.tar.gz"]],
            },
          }),
          expect.objectContaining({
            Action: "s3:ListBucket",
            Condition: { StringEquals: { "s3:prefix": "le/backup.tar.gz" } },
          }),
        ])
      );
      const serialized = JSON.stringify(all);
      expect(serialized).not.toContain("s3:List*");
      expect(serialized).not.toContain("s3:GetBucket*");
      expect(serialized).not.toContain("kms:");
      const put = all.find((s) =>
        JSON.stringify(s.Action).includes("s3:PutObject")
      );
      expect(JSON.stringify(put.Resource)).toContain("/le/backup.tar.gz");
    });

    test("include the KMS actions for an encrypted bucket", () => {
      const bucket = new Bucket(stack, "Bucket", {
        encryptionKey: new Key(stack, "Key"),
      });
      render(["example.com"], {
        authenticator: CertbotAuthenticator.standalone(),
        backup: { bucket },
      });
      const kms = statements().find((s) =>
        JSON.stringify(s.Action).includes("kms:")
      );
      expect(kms.Action).toEqual(
        expect.arrayContaining([
          "kms:Encrypt",
          "kms:ReEncrypt*",
          "kms:GenerateDataKey*",
          "kms:Decrypt",
        ])
      );
    });
  });
});
