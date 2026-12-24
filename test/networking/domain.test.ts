import { App, Duration, RemovalPolicy, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import {
  Certificate,
  CfnCertificate,
} from "aws-cdk-lib/aws-certificatemanager";
import { AnyPrincipal, Role } from "aws-cdk-lib/aws-iam";
import { IPublicHostedZone, PublicHostedZone } from "aws-cdk-lib/aws-route53";
import {
  CrossAccountDelegationDomain,
  DelegationDomain,
  Domain,
  ExistingZoneDomain,
} from "../../src/networking/domain";
import { DomainZone } from "../../src/networking/domain-zone";

describe("Domain", () => {
  const zoneName = "example.net";
  const fqdn = `widgets.${zoneName}`;

  const createStack = () =>
    new Stack(new App(), "Stack", {
      env: { account: "123456789012", region: "us-east-1" },
    });
  const importZone = (stack: Stack): IPublicHostedZone =>
    PublicHostedZone.fromPublicHostedZoneAttributes(stack, "Parent", {
      zoneName,
      hostedZoneId: "Z123456",
    });
  const importRole = (stack: Stack) =>
    Role.fromRoleArn(stack, "Role", "arn:aws:iam::210987654321:role/Delegate");
  const synthesize = (build: (stack: Stack) => void) => {
    const stack = createStack();
    build(stack);
    return Template.fromStack(stack);
  };

  describe("#fromDomainAttributes", () => {
    test("creates no resources", () => {
      const stack = createStack();
      const hostedZone = importZone(stack);
      const certificate = Certificate.fromCertificateArn(
        stack,
        "Cert",
        "arn:aws:acm:us-east-1:123456789012:certificate/wildcard"
      );
      const obj = Domain.fromDomainAttributes(stack, "Domain", {
        hostedZone,
        certificate,
      });

      expect(obj.name).toBe(zoneName);
      expect(obj.hostedZone).toBe(hostedZone);
      expect(obj.certificate).toBe(certificate);
      expect(Template.fromStack(stack).toJSON().Resources).toBeUndefined();
    });
  });

  describe("#constructor", () => {
    test("uses an existing hosted zone", () => {
      const stack = createStack();
      const hostedZone = importZone(stack);
      const obj = new Domain(stack, "Domain", {
        zone: DomainZone.fromHostedZone(hostedZone),
      });

      expect(obj.name).toBe(zoneName);
      expect(obj.hostedZone).toBe(hostedZone);
      const template = Template.fromStack(stack);
      template.resourceCountIs("AWS::Route53::HostedZone", 0);
      template.hasResourceProperties("AWS::CertificateManager::Certificate", {
        DomainName: `*.${zoneName}`,
      });
    });

    test("creates the certificate after a delegation", () => {
      const stack = createStack();
      const obj = new Domain(stack, "Domain", {
        zone: DomainZone.fromDelegation({
          parentHostedZone: importZone(stack),
          subdomain: "widgets",
        }),
      });

      expect(obj.name).toBe(fqdn);
      const template = Template.fromStack(stack);
      const [record] = Object.keys(
        template.findResources("AWS::Route53::RecordSet")
      );
      template.hasResource("AWS::CertificateManager::Certificate", {
        DependsOn: [record],
      });
    });

    test("creates the certificate after a cross-account delegation", () => {
      const stack = createStack();
      const obj = new Domain(stack, "Domain", {
        zone: DomainZone.fromCrossAccountDelegation({
          delegationRole: importRole(stack),
          parentHostedZoneName: zoneName,
          subdomain: "widgets",
          ttl: Duration.hours(1),
          assumeRoleRegion: "us-east-2",
        }),
      });

      expect(obj.name).toBe(fqdn);
      const template = Template.fromStack(stack);
      const [record] = Object.keys(
        template.findResources("Custom::CrossAccountZoneDelegation", {
          Properties: { TTL: 3600, AssumeRoleRegion: "us-east-2" },
        })
      );
      expect(record).toBeDefined();
      const [certificate] = Object.values(
        template.findResources("AWS::CertificateManager::Certificate")
      );
      expect(certificate.DependsOn).toContain(record);
    });
  });

  describe("replaces the deprecated constructs with identical resources", () => {
    test.each([undefined, RemovalPolicy.RETAIN])(
      "DelegationDomain with removal policy %s",
      (removalPolicy) => {
        const createOptions = (stack: Stack) => ({
          parentHostedZone: importZone(stack),
          subdomain: "widgets",
          removalPolicy,
        });
        const actual = synthesize((stack) => {
          const zone = DomainZone.fromDelegation(createOptions(stack));
          new Domain(stack, "Domain", { zone });
        });
        const expected = synthesize(
          (stack) => new DelegationDomain(stack, "Domain", createOptions(stack))
        );

        expect(actual.toJSON()).toEqual(expected.toJSON());
      }
    );

    test.each([undefined, RemovalPolicy.RETAIN])(
      "CrossAccountDelegationDomain with removal policy %s",
      (removalPolicy) => {
        const createOptions = (stack: Stack) => ({
          delegationRole: importRole(stack),
          parentHostedZoneName: zoneName,
          subdomain: "widgets",
          removalPolicy,
        });
        const actual = synthesize((stack) => {
          const zone = DomainZone.fromCrossAccountDelegation(
            createOptions(stack)
          );
          new Domain(stack, "Domain", { zone });
        });
        const expected = synthesize(
          (stack) =>
            new CrossAccountDelegationDomain(
              stack,
              "Domain",
              createOptions(stack)
            )
        );

        expect(actual.toJSON()).toEqual(expected.toJSON());
      }
    );

    test("ExistingZoneDomain", () => {
      const actual = synthesize((stack) => {
        const zone = DomainZone.fromHostedZone(importZone(stack));
        new Domain(stack, "Domain", { zone });
      });
      const expected = synthesize(
        (stack) =>
          new ExistingZoneDomain(stack, "Domain", {
            hostedZone: importZone(stack),
          })
      );

      expect(actual.toJSON()).toEqual(expected.toJSON());
    });

    test("keeps the logical IDs of deployed resources", () => {
      const template = synthesize((stack) => {
        const zone = DomainZone.fromDelegation({
          parentHostedZone: importZone(stack),
          subdomain: "widgets",
        });
        new Domain(stack, "Domain", { zone });
      });

      expect(Object.keys(template.toJSON().Resources).sort()).toEqual([
        "DomainCertificate6242C448",
        "DomainHostedZone7B4FA08D",
        "DomainRecord61445E00",
      ]);
    });
  });
});

describe("CrossAccountDelegationDomain", () => {
  const account = "123456789012";
  const region = "us-east-1";
  let app: App;
  let stack: Stack;

  beforeEach(() => {
    app = new App({});
    stack = new Stack(app, "Stack", {
      env: { account, region },
    });
  });

  afterEach(() => {
    // @ts-ignore: TS2322
    app = undefined;
    // @ts-ignore: TS2322
    stack = undefined;
  });

  describe("#constructor", () => {
    test("behaves as expected", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      const delegationRole = new Role(stack, "Role", {
        assumedBy: new AnyPrincipal(),
      });
      const obj = new CrossAccountDelegationDomain(stack, "Domain", {
        subdomain,
        parentHostedZoneName,
        delegationRole,
      });
      expect(obj.name).toStrictEqual(fqdn);
      expect(obj.hostedZone.zoneName).toStrictEqual(fqdn);
      expect(
        (obj.certificate.node.defaultChild as CfnCertificate).domainName
      ).toStrictEqual(`*.${fqdn}`);
    });

    test("synthesizes as expected", () => {
      const delegationRole = new Role(stack, "Role", {
        assumedBy: new AnyPrincipal(),
      });
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      new CrossAccountDelegationDomain(stack, "Domain", {
        subdomain,
        parentHostedZoneName,
        delegationRole,
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::Route53::HostedZone", {
        Name: `${fqdn}.`,
      });
      template.hasResourceProperties("Custom::CrossAccountZoneDelegation", {
        AssumeRoleArn: { "Fn::GetAtt": ["Role1ABCC5F0", "Arn"] },
        ParentZoneName: parentHostedZoneName,
        DelegatedZoneName: fqdn,
        DelegatedZoneNameServers: {
          "Fn::GetAtt": ["DomainHostedZone7B4FA08D", "NameServers"],
        },
        TTL: 172800,
      });
      template.hasResourceProperties("AWS::CertificateManager::Certificate", {
        DomainName: `*.${fqdn}`,
        ValidationMethod: "DNS",
        DomainValidationOptions: [
          {
            DomainName: `*.${fqdn}`,
            HostedZoneId: { Ref: "DomainHostedZone7B4FA08D" },
          },
        ],
      });
    });

    test("uses the region for temporary credentials", () => {
      new CrossAccountDelegationDomain(stack, "Domain", {
        subdomain: "widgets",
        parentHostedZoneName: "example.net",
        delegationRole: new Role(stack, "Role", {
          assumedBy: new AnyPrincipal(),
        }),
        assumeRoleRegion: "us-east-2",
      });

      Template.fromStack(stack).hasResourceProperties(
        "Custom::CrossAccountZoneDelegation",
        { AssumeRoleRegion: "us-east-2" }
      );
    });

    test("synthesizes as expected with removalPolicy", () => {
      const delegationRole = new Role(stack, "Role", {
        assumedBy: new AnyPrincipal(),
      });
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";

      new CrossAccountDelegationDomain(stack, "Domain", {
        subdomain,
        parentHostedZoneName,
        delegationRole,
        removalPolicy: RemovalPolicy.RETAIN,
      });

      const template = Template.fromStack(stack);
      template.hasResource("AWS::Route53::HostedZone", {
        UpdateReplacePolicy: "Retain",
        DeletionPolicy: "Retain",
      });
      template.hasResource("Custom::CrossAccountZoneDelegation", {
        UpdateReplacePolicy: "Retain",
        DeletionPolicy: "Retain",
      });
      template.hasResource("AWS::CertificateManager::Certificate", {
        UpdateReplacePolicy: "Retain",
        DeletionPolicy: "Retain",
      });
    });
  });
});

describe("DelegationDomain", () => {
  const account = "123456789012";
  const region = "us-east-1";
  let app: App;
  let stack: Stack;

  beforeEach(() => {
    app = new App({
      context: { "@aws-cdk/core:enablePartitionLiterals": true },
    });
    stack = new Stack(app, "Stack", {
      env: { account, region },
    });
    stack;
  });

  afterEach(() => {
    // @ts-ignore: TS2322
    app = undefined;
    // @ts-ignore: TS2322
    stack = undefined;
  });

  describe("#constructor", () => {
    test("behaves as expected", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      const parentHostedZone = new PublicHostedZone(stack, "Parent", {
        zoneName: parentHostedZoneName,
      });
      const obj = new DelegationDomain(stack, "Domain", {
        subdomain,
        parentHostedZone,
      });

      expect(obj.name).toStrictEqual(fqdn);
      expect(obj.hostedZone.zoneName).toStrictEqual(fqdn);
      expect(
        (obj.certificate.node.defaultChild as CfnCertificate).domainName
      ).toStrictEqual(`*.${fqdn}`);
    });

    test("synthesizes as expected", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const parentHostedZoneId = "Z123456";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      const parentHostedZone = PublicHostedZone.fromPublicHostedZoneAttributes(
        stack,
        "Parent",
        {
          zoneName: parentHostedZoneName,
          hostedZoneId: parentHostedZoneId,
        }
      );
      new DelegationDomain(stack, "Domain", {
        subdomain,
        parentHostedZone,
      });

      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::Route53::HostedZone", {
        Name: `${fqdn}.`,
      });
      template.hasResourceProperties("AWS::Route53::RecordSet", {
        HostedZoneId: parentHostedZoneId,
        Name: `${fqdn}.`,
        ResourceRecords: {
          "Fn::GetAtt": ["DomainHostedZone7B4FA08D", "NameServers"],
        },
        TTL: "172800",
        Type: "NS",
      });
      template.hasResourceProperties("AWS::CertificateManager::Certificate", {
        DomainName: `*.${fqdn}`,
        ValidationMethod: "DNS",
        DomainValidationOptions: [
          {
            DomainName: `*.${fqdn}`,
            HostedZoneId: { Ref: "DomainHostedZone7B4FA08D" },
          },
        ],
      });
    });

    test("synthesizes as expected with removalPolicy", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";

      const parentHostedZone = new PublicHostedZone(stack, "Parent", {
        zoneName: parentHostedZoneName,
      });
      new DelegationDomain(stack, "Domain", {
        subdomain,
        parentHostedZone,
        removalPolicy: RemovalPolicy.RETAIN,
      });

      const template = Template.fromStack(stack);
      template.hasResource("AWS::Route53::HostedZone", {
        UpdateReplacePolicy: "Retain",
        DeletionPolicy: "Retain",
      });
      template.hasResource("AWS::CertificateManager::Certificate", {
        UpdateReplacePolicy: "Retain",
        DeletionPolicy: "Retain",
      });
    });
  });

  describe("#applyRemovalPolicy", () => {
    test("applies to the hosted zone, record, and certificate", () => {
      const parentHostedZone = PublicHostedZone.fromPublicHostedZoneAttributes(
        stack,
        "Parent",
        { zoneName: "example.net", hostedZoneId: "Z123456" }
      );
      const obj = new DelegationDomain(stack, "Domain", {
        subdomain: "widgets",
        parentHostedZone,
      });

      obj.applyRemovalPolicy(RemovalPolicy.RETAIN);

      const template = Template.fromStack(stack);
      const retained = {
        UpdateReplacePolicy: "Retain",
        DeletionPolicy: "Retain",
      };
      template.hasResource("AWS::Route53::HostedZone", retained);
      template.hasResource("AWS::Route53::RecordSet", retained);
      template.hasResource("AWS::CertificateManager::Certificate", retained);
    });
  });
});

describe("ExistingZoneDomain", () => {
  const account = "123456789012";
  const region = "us-east-1";
  let app: App;
  let stack: Stack;

  beforeEach(() => {
    app = new App({});
    stack = new Stack(app, "Stack", {
      env: { account, region },
    });
    stack;
  });

  afterEach(() => {
    // @ts-ignore: TS2322
    app = undefined;
    // @ts-ignore: TS2322
    stack = undefined;
  });

  describe("#fromDomainAttributes", () => {
    test("behaves as expected", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      const hostedZone = new PublicHostedZone(stack, "Parent", {
        zoneName: fqdn,
      });
      const certificate = new Certificate(stack, "Cert", { domainName: fqdn });
      const obj = ExistingZoneDomain.fromDomainAttributes(stack, "Domain", {
        hostedZone,
        certificate,
      });

      expect(obj.name).toStrictEqual(fqdn);
      expect(obj.hostedZone).toBe(hostedZone);
      expect(obj.certificate).toBe(certificate);
    });
  });

  describe("#constructor", () => {
    test("behaves as expected", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      const hostedZone = new PublicHostedZone(stack, "Parent", {
        zoneName: fqdn,
      });
      const obj = new ExistingZoneDomain(stack, "Domain", { hostedZone });

      expect(obj.name).toStrictEqual(fqdn);
      expect(obj.hostedZone).toBe(hostedZone);
      expect(
        (obj.certificate.node.defaultChild as CfnCertificate).domainName
      ).toStrictEqual(`*.${fqdn}`);
    });

    test("synthesizes as expected", () => {
      const subdomain = "widgets";
      const parentHostedZoneName = "example.net";
      const parentHostedZoneId = "Z123456";
      const fqdn = `${subdomain}.${parentHostedZoneName}`;

      const hostedZone = PublicHostedZone.fromPublicHostedZoneAttributes(
        stack,
        "Parent",
        {
          zoneName: fqdn,
          hostedZoneId: parentHostedZoneId,
        }
      );
      new ExistingZoneDomain(stack, "Domain", { hostedZone });

      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::CertificateManager::Certificate", {
        DomainName: `*.${fqdn}`,
        ValidationMethod: "DNS",
        DomainValidationOptions: [
          {
            DomainName: `*.${fqdn}`,
            HostedZoneId: parentHostedZoneId,
          },
        ],
      });
    });
  });
});
