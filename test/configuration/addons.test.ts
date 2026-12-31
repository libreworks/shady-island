import { App, Duration, Errors, Size, Token, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import {
  Instance,
  InstanceType,
  LaunchTemplate,
  MachineImage,
  Port,
  SecurityGroup,
  UserData,
  Volume,
  Vpc,
} from "aws-cdk-lib/aws-ec2";
import { FileSystem } from "aws-cdk-lib/aws-efs";
import { Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Key } from "aws-cdk-lib/aws-kms";
import { HostedZone } from "aws-cdk-lib/aws-route53";
import { Bucket } from "aws-cdk-lib/aws-s3";
import { Secret } from "aws-cdk-lib/aws-secretsmanager";
import { StringParameter } from "aws-cdk-lib/aws-ssm";
import {
  InstanceFirewallAddOn,
  BucketSyncAddOn,
  ElasticFileSystemAddOn,
  UpdateRoute53AddOn,
  SecretFile,
  SecretFilesAddOn,
  ElasticBlockStoreAddOn,
} from "../../src/configuration/addons";
import { ShellCommands } from "../../src/configuration/commands";
import { FileSystemType } from "../../src/configuration/filesystem";
import { InstanceFirewall } from "../../src/configuration/firewall";
import { Starter } from "../../src/configuration/starter";

describe("addons", () => {
  let app: App;
  let stack: Stack;
  let vpc: Vpc;
  let machineImage = MachineImage.latestAmazonLinux2023();
  let instanceType = new InstanceType("t4g.small");

  beforeEach(() => {
    app = new App();
    stack = new Stack(app, "Stack");
    vpc = new Vpc(stack, "VPC", {});
  });

  afterEach(() => {
    // @ts-ignore: TS2322
    app = undefined;
    // @ts-ignore: TS2322
    stack = undefined;
    // @ts-ignore: TS2322
    vpc = undefined;
  });

  describe("InstanceFirewallAddOn", () => {
    let launchTemplate: LaunchTemplate;
    let starter: Starter;

    beforeEach(() => {
      launchTemplate = new LaunchTemplate(stack, "Instance", {
        userData: UserData.forLinux(),
        instanceType,
        machineImage,
        securityGroup: new SecurityGroup(stack, "SG", { vpc }),
        role: new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        }),
      });
      starter = Starter.forLaunchTemplate(launchTemplate);
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      launchTemplate = undefined;
      // @ts-ignore: TS2322
      starter = undefined;
    });

    describe("#configure", () => {
      test("behaves as expected", () => {
        const firewall = InstanceFirewall.iptables().inboundFromAnyIpv4(
          Port.icmpPing()
        );
        const obj = new InstanceFirewallAddOn(firewall);
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(Token.isUnresolved(firewall.buildCommands()));
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("synthesizes as expected", () => {
        const firewall = InstanceFirewall.iptables().inboundFromAnyIpv4(
          Port.icmpPing()
        );
        const obj = new InstanceFirewallAddOn(firewall, { priority: -1 });
        starter.withAddOns(obj);

        const template = Template.fromStack(stack);
        template.hasResourceProperties("AWS::EC2::LaunchTemplate", {
          LaunchTemplateData: {
            UserData: {
              "Fn::Base64": `#!/bin/bash\n${firewall
                .buildCommands()
                .join("\n")}`,
            },
          },
        });
      });
    });
  });

  describe("ElasticFileSystemAddOn", () => {
    let filesystem: FileSystem;
    let instance: Instance;
    let starter: Starter;

    beforeEach(() => {
      const securityGroup = new SecurityGroup(stack, "SecGrp", {
        vpc,
        allowAllOutbound: false,
        allowAllIpv6Outbound: false,
      });
      filesystem = new FileSystem(stack, "FileSystem", {
        vpc,
        securityGroup,
      });
      const instanceSecurityGroup = new SecurityGroup(stack, "SG", {
        vpc,
        allowAllOutbound: false,
        allowAllIpv6Outbound: false,
      });
      instance = new Instance(stack, "Instance", {
        machineImage,
        instanceType,
        vpc,
        securityGroup: instanceSecurityGroup,
      });
      starter = Starter.forInstance(instance);
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      filesystem = undefined;
      // @ts-ignore: TS2322
      instance = undefined;
      // @ts-ignore: TS2322
      starter = undefined;
    });

    describe("#configure", () => {
      test("behaves as expected", () => {
        const destination = "/mnt/efs";
        const obj = new ElasticFileSystemAddOn(filesystem, destination);
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(starter.orderedLines).toStrictEqual(
          ShellCommands.mountElasticFileSystem(filesystem, destination)
        );
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("synthesizes as expected", () => {
        instance.userData.addCommands(
          "mkdir -p /tmp/foobar",
          "touch /tmp/foobar"
        );
        const destination = "/mnt/stuff";
        const obj = new ElasticFileSystemAddOn(filesystem, destination, {
          priority: 20,
          chown: "www-data",
          chgrp: "www-data",
          chmod: 2775,
        });
        starter.withAddOns(obj);
        const template = Template.fromStack(stack);
        template.hasResourceProperties("AWS::EC2::Instance", {
          UserData: {
            "Fn::Base64": {
              "Fn::Join": [
                "",
                [
                  '#!/bin/bash\nmkdir -p /tmp/foobar\ntouch /tmp/foobar\nmkdir -p "/mnt/stuff"\nmount -t nfs4 -o nfsvers=4.1,rsize=1048576,wsize=1048576,hard,timeo=600,retrans=2,noresvport ',
                  { Ref: "FileSystem8A8E25C0" },
                  ".efs.",
                  { Ref: "AWS::Region" },
                  '.amazonaws.com:/ "/mnt/stuff"\nchmod 2775 "/mnt/stuff"\nchown \'www-data:www-data\' "/mnt/stuff"',
                ],
              ],
            },
          },
        });
        template.hasResourceProperties("AWS::EC2::SecurityGroupEgress", {
          GroupId: {
            "Fn::GetAtt": ["SGADB53937", "GroupId"],
          },
          IpProtocol: "tcp",
          Description: "Allow NFS traffic from EC2 to EFS",
          DestinationSecurityGroupId: {
            "Fn::GetAtt": ["SecGrpC0520ACF", "GroupId"],
          },
          FromPort: 2049,
          ToPort: 2049,
        });
        template.hasResourceProperties("AWS::EC2::SecurityGroupIngress", {
          IpProtocol: "tcp",
          Description: "Allow NFS traffic from EC2 to EFS",
          FromPort: 2049,
          GroupId: { "Fn::GetAtt": ["SecGrpC0520ACF", "GroupId"] },
          SourceSecurityGroupId: {
            "Fn::GetAtt": ["SGADB53937", "GroupId"],
          },
          ToPort: 2049,
        });
      });
    });
  });

  describe("UpdateRoute53AddOn", () => {
    let launchTemplate: LaunchTemplate;
    let starter: Starter;
    let hostedZone: HostedZone;

    beforeEach(() => {
      launchTemplate = new LaunchTemplate(stack, "Instance", {
        userData: UserData.forLinux(),
        instanceType,
        machineImage,
        securityGroup: new SecurityGroup(stack, "SG", { vpc }),
        role: new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        }),
      });
      starter = Starter.forLaunchTemplate(launchTemplate);
      hostedZone = new HostedZone(stack, "Zone", {
        zoneName: "si.example.com",
      });
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      launchTemplate = undefined;
      // @ts-ignore: TS2322
      starter = undefined;
      // @ts-ignore: TS2322
      hostedZone = undefined;
    });

    describe("#configure", () => {
      test("behaves as expected with ipv4", () => {
        const obj = new UpdateRoute53AddOn(hostedZone, "foobar");
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(starter.orderedLines).toStrictEqual([
          'metaToken=$(curl -sX PUT "http://instance-data/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")',
          'metaTokenHeader="X-aws-ec2-metadata-token: $metaToken"',
          "IMD=http://instance-data/latest/meta-data",
          'IMDNIM="$IMD/network/interfaces/macs"',
          'myNetworkMac=$(curl -sH "$metaTokenHeader" "$IMDNIM/")',
          'IMDNIMC="$IMDNIM/$myNetworkMac"',
          'myHostIpPublic=$(curl -sH "$metaTokenHeader" "${IMDNIMC}public-ipv4s")',
          expect.stringMatching(/.*"foobar\.si\.example\.com".*"Type":"A".*/),
        ]);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("behaves as expected with ipv6", () => {
        const obj = new UpdateRoute53AddOn(hostedZone, "foobar", {
          ipv4: false,
          ipv6: true,
        });
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(starter.orderedLines).toStrictEqual([
          'metaToken=$(curl -sX PUT "http://instance-data/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")',
          'metaTokenHeader="X-aws-ec2-metadata-token: $metaToken"',
          "IMD=http://instance-data/latest/meta-data",
          'IMDNIM="$IMD/network/interfaces/macs"',
          'myNetworkMac=$(curl -sH "$metaTokenHeader" "$IMDNIM/")',
          'IMDNIMC="$IMDNIM/$myNetworkMac"',
          'myHostIpv6=$(curl -sH "$metaTokenHeader" "${IMDNIMC}ipv6s")',
          expect.stringMatching(
            /.*"foobar\.si\.example\.com".*"Type":"AAAA".*/
          ),
        ]);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("behaves as expected with both", () => {
        const obj = new UpdateRoute53AddOn(hostedZone, "foobar", {
          ipv4: true,
          ipv6: true,
        });
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(starter.orderedLines).toStrictEqual([
          'metaToken=$(curl -sX PUT "http://instance-data/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")',
          'metaTokenHeader="X-aws-ec2-metadata-token: $metaToken"',
          "IMD=http://instance-data/latest/meta-data",
          'IMDNIM="$IMD/network/interfaces/macs"',
          'myNetworkMac=$(curl -sH "$metaTokenHeader" "$IMDNIM/")',
          'IMDNIMC="$IMDNIM/$myNetworkMac"',
          'myHostIpPublic=$(curl -sH "$metaTokenHeader" "${IMDNIMC}public-ipv4s")',
          'myHostIpv6=$(curl -sH "$metaTokenHeader" "${IMDNIMC}ipv6s")',
          expect.stringMatching(
            /.*"foobar\.si\.example\.com".*"Type":"A".*"foobar\.si\.example\.com".*"Type":"AAAA".*/
          ),
        ]);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("behaves as expected with neither", () => {
        const obj = new UpdateRoute53AddOn(hostedZone, "foobar", {
          ipv4: false,
          ipv6: false,
        });
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(starter.orderedLines).toStrictEqual([]);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("synthesizes as expected", () => {
        const obj = new UpdateRoute53AddOn(hostedZone, "foobar", {
          ipv4: true,
          ipv6: true,
        });
        starter.withAddOns(obj);
        const template = Template.fromStack(stack);
        template.hasResourceProperties("AWS::EC2::LaunchTemplate", {
          LaunchTemplateData: {
            UserData: {
              "Fn::Base64": {
                "Fn::Join": [
                  "",
                  [
                    '#!/bin/bash\nmetaToken=$(curl -sX PUT "http://instance-data/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")\nmetaTokenHeader="X-aws-ec2-metadata-token: $metaToken"\nIMD=http://instance-data/latest/meta-data\nIMDNIM="$IMD/network/interfaces/macs"\nmyNetworkMac=$(curl -sH "$metaTokenHeader" "$IMDNIM/")\nIMDNIMC="$IMDNIM/$myNetworkMac"\nmyHostIpPublic=$(curl -sH "$metaTokenHeader" "${IMDNIMC}public-ipv4s")\nmyHostIpv6=$(curl -sH "$metaTokenHeader" "${IMDNIMC}ipv6s")\naws route53 change-resource-record-sets --hosted-zone-id ',
                    { Ref: "ZoneA5DE4B68" },
                    ' --change-batch \'{"Changes":[{"Action":"UPSERT","ResourceRecordSet":{"Name":"foobar.si.example.com","Type":"A","TTL":300,"ResourceRecords":[{"Value":"\'$myHostIpPublic\'"}]}},{"Action":"UPSERT","ResourceRecordSet":{"Name":"foobar.si.example.com","Type":"AAAA","TTL":300,"ResourceRecords":[{"Value":"\'$myHostIpv6\'"}]}}]}\'',
                  ],
                ],
              },
            },
          },
        });
        template.hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: [
              {
                Action: "route53:changeResourceRecordSets",
                Condition: {
                  "ForAllValues:StringLike": {
                    "route53:ChangeResourceRecordSetsNormalizedRecordNames": [
                      "foobar.si.example.com",
                    ],
                  },
                  "ForAllValues:StringEquals": {
                    "route53:ChangeResourceRecordSetsActions": ["UPSERT"],
                    "route53:ChangeResourceRecordSetsRecordTypes": [
                      "A",
                      "AAAA",
                    ],
                  },
                },
                Effect: "Allow",
                Resource: {
                  "Fn::Join": [
                    "",
                    [
                      "arn:",
                      { Ref: "AWS::Partition" },
                      ":route53:::hostedzone/",
                      { Ref: "ZoneA5DE4B68" },
                    ],
                  ],
                },
              },
            ],
            Version: "2012-10-17",
          },
          PolicyName: "RoleDefaultPolicy5FFB7DAB",
        });
      });
    });
  });

  describe("BucketSyncAddOn", () => {
    let launchTemplate: LaunchTemplate;
    let bucket: Bucket;
    let starter: Starter;

    beforeEach(() => {
      launchTemplate = new LaunchTemplate(stack, "Instance", {
        userData: UserData.forLinux(),
        instanceType,
        machineImage,
        securityGroup: new SecurityGroup(stack, "SG", { vpc }),
        role: new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        }),
      });
      bucket = new Bucket(stack, "Bucket");
      starter = Starter.forLaunchTemplate(launchTemplate);
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      launchTemplate = undefined;
      // @ts-ignore: TS2322
      bucket = undefined;
      // @ts-ignore: TS2322
      starter = undefined;
    });

    describe("#configure", () => {
      test("behaves as expected", () => {
        const destinations = {
          "another-key": "/var/lib/something",
          "my-key": "/path/to/dir",
        };
        const obj = new BucketSyncAddOn(bucket, destinations);
        const spy = jest.spyOn(obj, "configure");
        starter.withAddOns(obj);
        expect(starter.orderedLines).toStrictEqual(
          ShellCommands.syncFromBucket(bucket, destinations)
        );
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(starter);
      });

      test("synthesizes as expected", () => {
        const obj = new BucketSyncAddOn(
          bucket,
          {
            "etc/cron.d": "/etc/cron.d",
          },
          { priority: 0 }
        );
        launchTemplate.userData!.addCommands(
          "apt update",
          "apt install nfs-common"
        );
        starter.withAddOns(obj);
        const template = Template.fromStack(stack);
        template.hasResourceProperties("AWS::EC2::LaunchTemplate", {
          LaunchTemplateData: {
            UserData: {
              "Fn::Base64": {
                "Fn::Join": [
                  "",
                  [
                    "#!/bin/bash\napt update\napt install nfs-common\naws --region ",
                    { Ref: "AWS::Region" },
                    ' s3 sync --only-show-errors "s3://',
                    { Ref: "Bucket83908E77" },
                    '/etc/cron.d" "/etc/cron.d"',
                  ],
                ],
              },
            },
          },
        });
        template.hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: [
              {
                Action: ["s3:GetObject*", "s3:GetBucket*", "s3:List*"],
                Effect: "Allow",
                Resource: [
                  { "Fn::GetAtt": ["Bucket83908E77", "Arn"] },
                  {
                    "Fn::Join": [
                      "",
                      [{ "Fn::GetAtt": ["Bucket83908E77", "Arn"] }, "/*"],
                    ],
                  },
                ],
              },
            ],
            Version: "2012-10-17",
          },
        });
      });
    });
  });

  describe("SecretFile", () => {
    let secret: Secret;

    beforeEach(() => {
      secret = new Secret(stack, "Secret");
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      secret = undefined;
    });

    describe("#render", () => {
      test("uses a hidden temporary file and replaces only changed files", () => {
        const file = SecretFile.secretsManager(secret);
        const commands = file.render("/run/secrets/nginx/tls.key");
        expect(commands[0]).toBe(
          'tmp=$(mktemp "/run/secrets/nginx/.tls.key.XXXXXX")'
        );
        expect(commands.slice(-2)).toStrictEqual([
          'sum=$(sha256sum < "$tmp")',
          'if [ -f "/run/secrets/nginx/tls.key" ] && [ "$(sha256sum < "/run/secrets/nginx/tls.key")" = "$sum" ]; then rm -f -- "$tmp"; else mv -f -- "$tmp" "/run/secrets/nginx/tls.key"; fi',
        ]);
      });

      test("downloads the secret and removes the trailing newline", () => {
        const file = SecretFile.secretsManager(secret);
        const commands = file.render("/run/secrets/db.json");
        expect(commands.slice(1, 3)).toStrictEqual([
          ...ShellCommands.downloadSecret(secret, "$tmp"),
          'truncate -s -1 "$tmp"',
        ]);
      });

      test("defaults to mode 400 without ownership changes", () => {
        const file = SecretFile.secretsManager(secret);
        const commands = file.render("/run/secrets/db.json");
        expect(commands).toContain('chmod 400 "$tmp"');
        expect(commands.some((c) => /^ch(own|grp) /.test(c))).toBe(false);
      });

      test("renders ownership and the mode as written", () => {
        const file = SecretFile.secretsManager(secret, {
          chown: "www-data",
          chgrp: "www-data",
          chmod: 440,
        });
        const commands = file.render("/run/secrets/db.json");
        expect(commands.slice(3)).toStrictEqual([
          "chown 'www-data:www-data' \"$tmp\"",
          'chmod 440 "$tmp"',
          'sum=$(sha256sum < "$tmp")',
          'if [ -f "/run/secrets/db.json" ] && [ "$(sha256sum < "/run/secrets/db.json")" = "$sum" ]; then rm -f -- "$tmp"; else mv -f -- "$tmp" "/run/secrets/db.json"; fi',
        ]);
      });
    });

    describe(".parameterStore", () => {
      let parameter: StringParameter;

      beforeEach(() => {
        parameter = new StringParameter(stack, "Parameter", {
          stringValue: "hunter2",
        });
      });

      afterEach(() => {
        // @ts-ignore: TS2322
        parameter = undefined;
      });

      test("downloads the parameter", () => {
        const file = SecretFile.parameterStore(parameter, { chmod: 440 });
        const commands = file.render("/run/secrets/password");
        expect(commands.slice(1, 4)).toStrictEqual([
          ...ShellCommands.downloadParameter(parameter, "$tmp"),
          'truncate -s -1 "$tmp"',
          'chmod 440 "$tmp"',
        ]);
      });

      test("grants read access to the parameter", () => {
        const role = new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        });
        SecretFile.parameterStore(parameter).grantRead(role);
        Template.fromStack(stack).hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({
                Action: Match.arrayWith(["ssm:GetParameter"]),
              }),
            ]),
          },
        });
      });
    });

    describe("#grantRead", () => {
      test("grants read access to the secret", () => {
        const role = new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        });
        const file = SecretFile.secretsManager(secret);
        file.grantRead(role);
        const template = Template.fromStack(stack);
        template.hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({
                Action: [
                  "secretsmanager:GetSecretValue",
                  "secretsmanager:DescribeSecret",
                ],
                Resource: { Ref: Match.stringLikeRegexp("^Secret") },
              }),
            ]),
          },
        });
      });
    });
  });

  describe("SecretFilesAddOn", () => {
    let secret: Secret;
    let instance: Instance;
    let starter: Starter;

    beforeEach(() => {
      secret = new Secret(stack, "Secret");
      instance = new Instance(stack, "Instance", {
        machineImage,
        instanceType,
        vpc,
      });
      starter = Starter.forInstance(instance);
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      secret = undefined;
      // @ts-ignore: TS2322
      instance = undefined;
      // @ts-ignore: TS2322
      starter = undefined;
    });

    describe("#constructor", () => {
      test("throws when there are no files", () => {
        expect(() => new SecretFilesAddOn({})).toThrow(/At least one/);
      });

      test("throws a validation error", () => {
        expect.assertions(1);
        try {
          new SecretFilesAddOn({});
        } catch (e) {
          expect(Errors.isValidationError(e)).toBe(true);
        }
      });

      test.each([
        ["/etc/passwd", /relative/],
        ["a//b", /invalid segment/],
        ["./a", /invalid segment/],
        ["../a", /invalid segment/],
        ["a/", /invalid segment/],
        ['a"b', /unsafe character/],
        ["a$b", /unsafe character/],
        ["a`b", /unsafe character/],
        ["a\\b", /unsafe character/],
        ["a\nb", /unsafe character/],
      ])("throws for the key %j", (key, message) => {
        const files = { [key]: SecretFile.secretsManager(secret) };
        expect(() => new SecretFilesAddOn(files)).toThrow(message);
      });

      test("throws when a key is a parent of another", () => {
        const files = {
          nginx: SecretFile.secretsManager(secret),
          "nginx/tls.key": SecretFile.secretsManager(secret),
        };
        expect(() => new SecretFilesAddOn(files)).toThrow(/parent/);
      });

      test("allows keys that share a prefix but not a directory", () => {
        const files = {
          nginx: SecretFile.secretsManager(secret),
          "nginx2/tls.key": SecretFile.secretsManager(secret),
        };
        expect(() => new SecretFilesAddOn(files)).not.toThrow();
      });

      test.each([
        [{ directory: "run/secrets" }, /absolute/],
        [{ directory: "/run/$secrets" }, /unsafe character/],
        [{ lifetime: Duration.seconds(59) }, /at least one minute/],
        [{ lifetime: Duration.millis(60500) }, /whole number/],
        [{ lifetime: Duration.seconds(Token.asNumber({ Ref: "X" })) }, /token/],
        [{ unitName: "my secrets" }, /unit name/],
        [{ unitName: "secrets.service" }, undefined],
        [{ requiredBy: ["nginx"] }, /unit name/],
        [{ requiredBy: ["nginx.service; reboot"] }, /unit name/],
        [{ requiredBy: ["secrets.service"] }, /overwritten/],
        [{ unitName: "app", requiredBy: ["app.service"] }, /overwritten/],
        [{ requiredBy: ["secrets-refresh.service"] }, undefined],
        [
          {
            requiredBy: ["secrets-refresh.service"],
            lifetime: Duration.hours(1),
          },
          /overwritten/,
        ],
      ])("validates the properties %j", (props, message) => {
        const files = { "db.json": SecretFile.secretsManager(secret) };
        if (message) {
          expect(() => new SecretFilesAddOn(files, props)).toThrow(message);
        } else {
          expect(() => new SecretFilesAddOn(files, props)).not.toThrow();
        }
      });
    });

    describe("#configure", () => {
      test("installs the fetch script and boot unit with defaults", () => {
        const addOn = new SecretFilesAddOn({
          "db.json": SecretFile.secretsManager(secret),
        });
        starter.withAddOns(addOn);
        const script = starter.orderedLines.join("\n");
        expect(starter.orderedLines.slice(0, 8)).toStrictEqual([
          'mkdir -p -m "0755" "/usr/local/libexec/shady-island"',
          "cat << 'END_OF_FILE' > \"/usr/local/libexec/shady-island/secrets-fetch\"",
          "#!/bin/bash",
          "set -eu",
          "umask 0077",
          'tmp=""',
          `trap 'rm -f -- "$tmp"' EXIT`,
          'mkdir -p -m "0755" "/run"',
        ]);
        expect(script).toContain(
          [
            'mkdir -p -m "0755" "/run/secrets"',
            'tmp=$(mktemp "/run/secrets/.db.json.XXXXXX")',
          ].join("\n")
        );
        expect(script).toContain(
          [
            "END_OF_FILE",
            'chmod 0700 "/usr/local/libexec/shady-island/secrets-fetch"',
            "cat << 'END_OF_FILE' > \"/etc/systemd/system/secrets.service\"",
            "[Unit]",
            "Description=Fetch secret files (secrets)",
            "Wants=network-online.target",
            "After=network-online.target",
            "",
            "[Service]",
            "Type=oneshot",
            "RemainAfterExit=yes",
            "ExecStart=/usr/local/libexec/shady-island/secrets-fetch",
            "TimeoutStartSec=5min",
            "Environment=AWS_RETRY_MODE=standard AWS_MAX_ATTEMPTS=8 AWS_METADATA_SERVICE_NUM_ATTEMPTS=5 AWS_METADATA_SERVICE_TIMEOUT=2",
            "",
            "[Install]",
            "WantedBy=multi-user.target",
            "END_OF_FILE",
            "systemctl daemon-reload",
            "systemctl enable secrets.service",
            "systemctl restart secrets.service",
          ].join("\n")
        );
        expect(script.endsWith("systemctl restart secrets.service")).toBe(true);
      });

      test("creates each subdirectory once, shallowest first", () => {
        const addOn = new SecretFilesAddOn(
          {
            "a/b/x": SecretFile.secretsManager(secret),
            "a/c/y": SecretFile.secretsManager(secret),
            z: SecretFile.secretsManager(secret),
          },
          { directory: "/srv/app/secrets" }
        );
        starter.withAddOns(addOn);
        const directories = starter.orderedLines.filter((line) =>
          line.startsWith('mkdir -p -m "0755" "/srv')
        );
        expect(directories).toStrictEqual([
          'mkdir -p -m "0755" "/srv"',
          'mkdir -p -m "0755" "/srv/app"',
          'mkdir -p -m "0755" "/srv/app/secrets"',
          'mkdir -p -m "0755" "/srv/app/secrets/a"',
          'mkdir -p -m "0755" "/srv/app/secrets/a/b"',
          'mkdir -p -m "0755" "/srv/app/secrets/a/c"',
        ]);
      });

      test("orders the unit before and requires it by requiredBy", () => {
        const addOn = new SecretFilesAddOn(
          { "db.json": SecretFile.secretsManager(secret) },
          {
            unitName: "app-secrets",
            requiredBy: ["app.service", "nginx.service"],
          }
        );
        starter.withAddOns(addOn);
        const lines = starter.orderedLines;
        expect(lines).toContain("Before=app.service nginx.service");
        expect(lines).toContain("RequiredBy=app.service nginx.service");
        expect(lines.slice(-2)).toStrictEqual([
          "systemctl enable app-secrets.service",
          "systemctl restart app-secrets.service",
        ]);
      });

      test("never orders the boot unit after cloud-init", () => {
        const addOn = new SecretFilesAddOn(
          { "db.json": SecretFile.secretsManager(secret) },
          { requiredBy: ["app.service"], lifetime: Duration.hours(1) }
        );
        starter.withAddOns(addOn);
        const after = starter.orderedLines.filter((l) =>
          l.startsWith("After=")
        );
        for (const line of after) {
          expect(line).not.toMatch(
            /multi-user\.target|cloud-init\.target|cloud-final\.service/
          );
        }
      });

      test("adds no timer without a lifetime", () => {
        const addOn = new SecretFilesAddOn({
          "db.json": SecretFile.secretsManager(secret),
        });
        starter.withAddOns(addOn);
        expect(starter.orderedLines.join("\n")).not.toContain("refresh");
      });

      test.each([
        [Duration.hours(1), "3600s", "300s"],
        [Duration.minutes(10), "600s", "60s"],
      ])("adds the timer for a lifetime of %s", (lifetime, every, jitter) => {
        const addOn = new SecretFilesAddOn(
          { "db.json": SecretFile.secretsManager(secret) },
          { lifetime }
        );
        starter.withAddOns(addOn);
        const script = starter.orderedLines.join("\n");
        expect(script).toContain(
          [
            "cat << 'END_OF_FILE' > \"/etc/systemd/system/secrets-refresh.service\"",
            "[Unit]",
            "Description=Refresh secret files (secrets)",
            "Wants=network-online.target",
            "After=network-online.target secrets.service",
            "",
            "[Service]",
            "Type=oneshot",
            "ExecStart=/usr/local/libexec/shady-island/secrets-fetch",
          ].join("\n")
        );
        expect(script).toContain(
          [
            "cat << 'END_OF_FILE' > \"/etc/systemd/system/secrets-refresh.timer\"",
            "[Unit]",
            "Description=Refresh secret files periodically (secrets)",
            "",
            "[Timer]",
            `OnActiveSec=${every}`,
            `OnUnitActiveSec=${every}`,
            `RandomizedDelaySec=${jitter}`,
            "",
            "[Install]",
            "WantedBy=timers.target",
            "END_OF_FILE",
          ].join("\n")
        );
        expect(starter.orderedLines.slice(-3)).toStrictEqual([
          "systemctl enable secrets.service",
          "systemctl restart secrets.service",
          "systemctl enable --now secrets-refresh.timer",
        ]);
      });

      test("uses the priority", () => {
        const addOn = new SecretFilesAddOn(
          { "db.json": SecretFile.secretsManager(secret) },
          { priority: 20 }
        );
        starter.addScript(10, "echo ten").withAddOns(addOn);
        expect(starter.orderedLines[0]).toBe("echo ten");
      });

      test("grants read access to each secret", () => {
        const addOn = new SecretFilesAddOn({
          "db.json": SecretFile.secretsManager(secret),
        });
        starter.withAddOns(addOn);
        Template.fromStack(stack).hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({
                Action: [
                  "secretsmanager:GetSecretValue",
                  "secretsmanager:DescribeSecret",
                ],
                Resource: { Ref: Match.stringLikeRegexp("^Secret") },
              }),
            ]),
          },
        });
      });
    });
  });

  describe("ElasticBlockStoreAddOn", () => {
    let volume: Volume;
    let instance: Instance;
    let starter: Starter;
    const filesystem = { type: FileSystemType.XFS };

    beforeEach(() => {
      volume = new Volume(stack, "Volume", {
        availabilityZone: "us-east-1a",
        size: Size.gibibytes(10),
      });
      instance = new Instance(stack, "Instance", {
        machineImage,
        instanceType,
        vpc,
      });
      starter = Starter.forInstance(instance);
    });

    afterEach(() => {
      // @ts-ignore: TS2322
      volume = undefined;
      // @ts-ignore: TS2322
      instance = undefined;
      // @ts-ignore: TS2322
      starter = undefined;
    });

    describe("#constructor", () => {
      test.each([
        ["srv/data", /absolute/],
        ["/srv/my data", /unsafe character/],
        ["/srv/data\n", /unsafe character/],
        ["/srv/$data", /unsafe character/],
        ['/srv/"data', /unsafe character/],
      ])("throws for the mount point %j", (mountPoint, message) => {
        expect(
          () => new ElasticBlockStoreAddOn(volume, mountPoint, { filesystem })
        ).toThrow(message);
      });

      test.each([
        [{ deviceName: "/dev/xvda" }, /device name/],
        [{ deviceName: "/dev/xvdq" }, /device name/],
        [{ deviceName: "/dev/nvme1n1" }, /device name/],
        [{ deviceName: "/dev/sdf" }, /Use a name from/],
        [{ deviceName: "/dev/xvdf" }, undefined],
        [{ deviceName: "/dev/xvdp" }, undefined],
        [{ mountOptions: [] }, /cannot be empty/],
        [{ mountOptions: ["defaults,nofail"] }, /mount option/],
        [{ mountOptions: ["no fail"] }, /mount option/],
        [{ mountOptions: [""] }, /mount option/],
        [{ mountOptions: ['context="system_u"'] }, /mount option/],
        [{ mountOptions: ["uid=$(id -u)"] }, /mount option/],
        [{ mountOptions: ["uid=`id -u`"] }, /mount option/],
        [{ mountOptions: ["x-label=a\\b"] }, /mount option/],
        [{ mountOptions: ["mode=0755"] }, undefined],
        [{ mountOptions: ["defaults", "noatime"] }, undefined],
      ])("validates the properties %j", (props, message) => {
        const create = () =>
          new ElasticBlockStoreAddOn(volume, "/srv/data", {
            filesystem,
            ...props,
          });
        if (message) {
          expect(create).toThrow(message);
        } else {
          expect(create).not.toThrow();
        }
      });

      test("throws a validation error", () => {
        expect.assertions(1);
        try {
          new ElasticBlockStoreAddOn(volume, "srv", { filesystem });
        } catch (e) {
          expect(Errors.isValidationError(e)).toBe(true);
        }
      });
    });

    describe("#configure", () => {
      test("runs every step inside a subshell", () => {
        const addOn = new ElasticBlockStoreAddOn(volume, "/srv/data", {
          filesystem,
        });
        starter.withAddOns(addOn);
        const lines = starter.orderedLines;
        expect(lines[0]).toBe("(");
        expect(lines[lines.length - 1]).toMatch(
          /^\) \|\| echo "Unable to attach and mount volume .* at \/srv\/data" >&2$/
        );
        expect(lines.slice(1, -1).every((l) => l.startsWith("  "))).toBe(true);
      });

      test.each([
        [undefined, undefined],
        ["/dev/xvdf", undefined],
        ["/dev/xvdg", "/dev/xvdg"],
      ])("throws for device names %s and %s", (first, second) => {
        const create = (mountPoint: string, deviceName?: string) =>
          new ElasticBlockStoreAddOn(volume, mountPoint, {
            filesystem,
            deviceName,
          });
        starter.withAddOns(create("/srv/data", first));
        expect(() => starter.withAddOns(create("/srv/logs", second))).toThrow(
          /already in use/
        );
      });

      test("allows different device names, or the same on another starter", () => {
        const create = (deviceName?: string) =>
          new ElasticBlockStoreAddOn(volume, "/srv/data", {
            filesystem,
            deviceName,
          });
        const other = Starter.forInstance(
          new Instance(stack, "Other", { machineImage, instanceType, vpc })
        );
        expect(() => {
          starter.withAddOns(create(), create("/dev/xvdg"));
          other.withAddOns(create());
        }).not.toThrow();
      });

      test("uses the default device name, mount options, and no ownership", () => {
        const addOn = new ElasticBlockStoreAddOn(volume, "/srv/data", {
          filesystem,
        });
        starter.withAddOns(addOn);
        const script = starter.orderedLines.join("\n");
        expect(script).toContain('--device "/dev/xvdf" || exit 1');
        expect(script).toContain(
          '"/dev/disk/by-id/nvme-Amazon_Elastic_Block_Store_vol${volumeId#vol-}" "/dev/xvdf"'
        );
        expect(script).toContain('    mkfs -t xfs "$device" || exit 1');
        expect(script).toContain(
          "UUID=$uuid /srv/data xfs defaults,nofail 0 2"
        );
        expect(script).not.toContain('if [ "$formatted" -eq 1 ]');
      });

      test("uses custom properties and quotes each mkfs option", () => {
        const addOn = new ElasticBlockStoreAddOn(volume, "/srv/data", {
          filesystem: {
            type: FileSystemType.EXT4,
            mkfsOptions: ["-L", "app's files"],
          },
          deviceName: "/dev/xvdg",
          mountOptions: ["defaults", "noatime"],
        });
        starter.withAddOns(addOn);
        const script = starter.orderedLines.join("\n");
        expect(script).toContain('--device "/dev/xvdg" || exit 1');
        expect(script).toContain(
          `    mkfs -t ext4 '-L' 'app'\\''s files' "$device" || exit 1`
        );
        expect(script).toContain(
          "UUID=$uuid /srv/data ext4 defaults,noatime 0 2"
        );
      });

      test("formats only a readable, blank volume", () => {
        const addOn = new ElasticBlockStoreAddOn(volume, "/srv/data", {
          filesystem,
        });
        starter.withAddOns(addOn);
        expect(starter.orderedLines.join("\n")).toContain(
          [
            '  blkid -p "$device" > /dev/null || blkidStatus=$?',
            '  if [ "$blkidStatus" -eq 2 ]; then',
            "    zeros=$(head -c 1048576 \"$device\" | LC_ALL=C tr -dc '\\000' | wc -c)",
            '    if [ "$zeros" -ne 1048576 ]; then',
            '      echo "No filesystem found on $device, but it is unreadable or not blank; not formatting it" >&2',
            "      exit 1",
            "    fi",
            '    mkfs -t xfs "$device" || exit 1',
            "    formatted=1",
            '  elif [ "$blkidStatus" -ne 0 ]; then',
            '    echo "Unable to probe $device for a filesystem" >&2',
            "    exit 1",
            "  fi",
          ].join("\n")
        );
      });

      test("sets the mode and ownership only after formatting", () => {
        const addOn = new ElasticBlockStoreAddOn(volume, "/srv/data", {
          filesystem,
          chown: "www-data",
          chgrp: "www-data",
          chmod: 2775,
        });
        starter.withAddOns(addOn);
        expect(starter.orderedLines.slice(-7)).toStrictEqual([
          '  mount "/srv/data"',
          '  mountpoint -q "/srv/data" || exit 1',
          '  if [ "$formatted" -eq 1 ]; then',
          '    chmod 2775 "/srv/data" || exit 1',
          "    chown 'www-data:www-data' \"/srv/data\" || exit 1",
          "  fi",
          expect.stringMatching(/^\) \|\| echo/),
        ]);
      });

      test("uses the priority", () => {
        const addOn = new ElasticBlockStoreAddOn(volume, "/srv/data", {
          filesystem,
          priority: 20,
        });
        starter.addScript(15, "echo fifteen").withAddOns(addOn);
        expect(starter.orderedLines[0]).toBe("echo fifteen");
      });

      test("grants permission to attach and describe volumes", () => {
        starter.withAddOns(
          new ElasticBlockStoreAddOn(volume, "/srv/data", { filesystem })
        );
        const template = Template.fromStack(stack);
        template.hasResourceProperties("AWS::IAM::Policy", {
          PolicyDocument: {
            Statement: Match.arrayWith([
              Match.objectLike({
                Action: "ec2:AttachVolume",
                Resource: Match.arrayWith([
                  Match.objectLike({ "Fn::Join": Match.anyValue() }),
                ]),
              }),
              Match.objectLike({
                Action: "ec2:DescribeVolumes",
                Resource: "*",
              }),
            ]),
          },
        });
        expect(JSON.stringify(template.toJSON())).not.toContain(
          "kms:CreateGrant"
        );
      });

      test("grants KMS access for a volume with an encryption key", () => {
        const encryptionKey = new Key(stack, "Key");
        const encrypted = new Volume(stack, "Encrypted", {
          availabilityZone: "us-east-1a",
          size: Size.gibibytes(10),
          encrypted: true,
          encryptionKey,
        });
        starter.withAddOns(
          new ElasticBlockStoreAddOn(encrypted, "/srv/data", { filesystem })
        );
        expect(JSON.stringify(Template.fromStack(stack).toJSON())).toContain(
          "kms:CreateGrant"
        );
      });
    });
  });
});
