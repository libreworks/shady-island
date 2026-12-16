import { App, CfnParameter, Duration, Stack } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import {
  IAliasRecordTarget,
  PublicHostedZone,
  RecordTarget,
  TxtRecord,
} from "aws-cdk-lib/aws-route53";
import { ExistingZoneDomain, IDomain } from "../../src/networking/domain";
import {
  DnsRecordType,
  DomainEndpoint,
} from "../../src/networking/domain-endpoint";

const account = "123456789012";
const zoneName = "test.example.com";
const fqdn = `www.${zoneName}`;
const alias = "www.example.org";

const arn = (region: string, id: string) =>
  `arn:aws:acm:${region}:${account}:certificate/${id}`;

function createStack(region?: string, context?: Record<string, unknown>) {
  return new Stack(new App({ context }), "Stack", {
    env: region ? { account, region } : undefined,
  });
}

function importCertificate(stack: Stack, region: string, id: string) {
  return Certificate.fromCertificateArn(stack, id, arn(region, id));
}

function importDomain(stack: Stack, name: string = zoneName): IDomain {
  return ExistingZoneDomain.fromDomainAttributes(stack, "Domain", {
    hostedZone: PublicHostedZone.fromPublicHostedZoneAttributes(stack, "Zone", {
      zoneName: name,
      hostedZoneId: "Z123456",
    }),
    certificate: importCertificate(
      stack,
      stack.region.startsWith("us-") ? stack.region : "us-east-2",
      "wildcard"
    ),
  });
}

describe("DomainEndpoint", () => {
  describe("#constructor", () => {
    test("has only the FQDN without aliases", () => {
      const domain = importDomain(createStack("us-east-1"));
      const obj = domain.addEndpoint("www");

      expect(obj.domain).toBe(domain);
      expect(obj.node.scope).toBe(domain);
      expect(obj.node.id).toBe("www");
      expect(obj.fqdn).toBe(fqdn);
      expect(obj.aliases).toEqual([]);
      expect(obj.canonicalName).toBe(fqdn);
      expect(obj.hostnames).toEqual([fqdn]);
      expect(obj.urls).toEqual([`https://${fqdn}`]);
    });

    test("has all hostnames with aliases", () => {
      const stack = createStack("us-east-1");
      const obj = importDomain(stack).addEndpoint("www", {
        aliases: [alias, "example.org"],
        certificate: importCertificate(stack, "us-east-1", "custom"),
      });

      expect(obj.aliases).toEqual([alias, "example.org"]);
      expect(obj.canonicalName).toBe(alias);
      expect(obj.hostnames).toEqual([fqdn, alias, "example.org"]);
      expect(obj.urls).toEqual([
        `https://${fqdn}`,
        `https://${alias}`,
        "https://example.org",
      ]);
    });

    test("cannot be changed through its arrays", () => {
      const stack = createStack("us-east-1");
      const aliases = [alias];
      const obj = importDomain(stack).addEndpoint("www", {
        aliases,
        certificate: importCertificate(stack, "us-east-1", "custom"),
      });
      aliases.push("a.example.org");
      obj.aliases.push("b.example.org");

      expect(obj.aliases).toEqual([alias]);
    });

    test("supports several endpoints in a domain", () => {
      const stack = createStack("us-east-1");
      const domain = importDomain(stack);
      const custom = importCertificate(stack, "us-east-1", "custom");
      const www = domain.addEndpoint("www", {
        aliases: [alias],
        certificate: custom,
      });
      const api = domain.addEndpoint("api");

      expect(www.certificate).toBe(custom);
      expect(api.certificate).toBe(domain.certificate);
      expect(api.hostnames).toEqual([`api.${zoneName}`]);
    });

    test.each(["", "a.b", "-www", "www-", "*", "WWW"])(
      "rejects name '%s'",
      (name) => {
        const stack = createStack("us-east-1");
        const domain = importDomain(stack);
        expect(
          () => new DomainEndpoint(stack, "Test", { domain, name })
        ).toThrow("single lowercase DNS label");
      }
    );

    test.each([
      "",
      "localhost",
      "https://www.example.org",
      "www.example.org.",
      "WWW.example.org",
      "a.*.example.org",
    ])("rejects alias '%s'", (value) => {
      const stack = createStack("us-east-1");
      const certificate = importCertificate(stack, "us-east-1", "custom");
      expect(() =>
        importDomain(stack).addEndpoint("www", {
          aliases: [value],
          certificate,
        })
      ).toThrow(`The alias must be a lowercase hostname: "${value}"`);
    });

    test.each([[[fqdn]], [[alias, alias]]])(
      "rejects duplicate aliases %j",
      (aliases) => {
        const stack = createStack("us-east-1");
        const certificate = importCertificate(stack, "us-east-1", "custom");
        expect(() =>
          importDomain(stack).addEndpoint("www", { aliases, certificate })
        ).toThrow(`The hostnames for ${fqdn} contain a duplicate`);
      }
    );

    test("accepts wildcard and token aliases", () => {
      const stack = createStack("us-east-1");
      const token = new CfnParameter(stack, "Alias").valueAsString;
      const obj = importDomain(stack).addEndpoint("www", {
        aliases: ["*.example.org", token],
        certificate: importCertificate(stack, "us-east-1", "custom"),
      });

      expect(obj.aliases).toEqual(["*.example.org", token]);
    });

    test("requires a certificate for aliases", () => {
      const domain = importDomain(createStack("us-east-1"));
      expect(() => domain.addEndpoint("www", { aliases: [alias] })).toThrow(
        `A certificate is required for ${fqdn}`
      );
    });

    test("rejects certificates in the wrong region", () => {
      const stack = createStack("us-east-2");
      const domain = importDomain(stack);
      expect(() =>
        domain.addEndpoint("www", {
          certificate: importCertificate(stack, "us-east-1", "custom"),
        })
      ).toThrow("must be in us-east-2, but it is in us-east-1");
      expect(() =>
        domain.addEndpoint("api", {
          edgeCertificate: importCertificate(stack, "us-east-2", "edge"),
        })
      ).toThrow("must be in us-east-1, but it is in us-east-2");
    });
  });

  describe("certificates", () => {
    test("us-east-1 uses the wildcard by default", () => {
      const domain = importDomain(createStack("us-east-1"));
      const obj = domain.addEndpoint("www");

      expect(obj.certificate).toBe(domain.certificate);
      expect(obj.regionalCertificates).toEqual([domain.certificate]);
      expect(obj.edgeCertificate).toBe(domain.certificate);
    });

    test("us-east-1 uses a wildcard created in the stack", () => {
      const stack = createStack("us-east-1");
      const domain = new ExistingZoneDomain(stack, "Domain", {
        hostedZone: new PublicHostedZone(stack, "Zone", { zoneName }),
      });

      expect(domain.addEndpoint("www").edgeCertificate).toBe(
        domain.certificate
      );
    });

    test("us-east-1 uses a custom certificate everywhere", () => {
      const stack = createStack("us-east-1");
      const domain = importDomain(stack);
      const certificate = importCertificate(stack, "us-east-1", "custom");
      const obj = domain.addEndpoint("www", { certificate });

      expect(obj.certificate).toBe(certificate);
      expect(obj.regionalCertificates).toEqual([
        domain.certificate,
        certificate,
      ]);
      expect(obj.edgeCertificate).toBe(certificate);
    });

    test("other regions use a certificate per region", () => {
      const stack = createStack("us-east-2");
      const certificate = importCertificate(stack, "us-east-2", "custom");
      const edgeCertificate = importCertificate(stack, "us-east-1", "edge");
      const obj = importDomain(stack).addEndpoint("www", {
        certificate,
        edgeCertificate,
      });

      expect(obj.certificate).toBe(certificate);
      expect(obj.edgeCertificate).toBe(edgeCertificate);
    });

    test("other regions only require an edge certificate when it is used", () => {
      const domain = importDomain(createStack("us-east-2"));
      const obj = domain.addEndpoint("www");

      expect(obj.certificate).toBe(domain.certificate);
      expect(() => obj.edgeCertificate).toThrow(
        `An edge certificate in us-east-1 is required for ${fqdn}`
      );
    });

    test("aliases only require a regional certificate when it is used", () => {
      const stack = createStack("us-east-2");
      const edgeCertificate = importCertificate(stack, "us-east-1", "edge");
      const obj = importDomain(stack).addEndpoint("www", {
        aliases: [alias],
        edgeCertificate,
      });

      expect(obj.hostnames).toEqual([fqdn, alias]);
      expect(obj.edgeCertificate).toBe(edgeCertificate);
      const message = `A certificate in the region of the stack is required for ${fqdn}`;
      expect(() => obj.certificate).toThrow(message);
      expect(() => obj.regionalCertificates).toThrow(message);
    });

    test("rejects an imported wildcard in another region when it is used", () => {
      const stack = createStack("us-east-2");
      const domain = ExistingZoneDomain.fromDomainAttributes(stack, "Domain", {
        hostedZone: new PublicHostedZone(stack, "Zone", { zoneName }),
        certificate: importCertificate(stack, "us-east-1", "wildcard"),
      });
      const certificate = importCertificate(stack, "us-east-2", "custom");
      const www = domain.addEndpoint("www", { certificate });
      const api = domain.addEndpoint("api");
      const message = `The wildcard certificate for ${zoneName} must be in us-east-2, but it is in us-east-1`;

      expect(www.certificate).toBe(certificate);
      expect(() => www.regionalCertificates).toThrow(message);
      expect(() => api.certificate).toThrow(message);
      expect(api.edgeCertificate).toBe(domain.certificate);
    });

    test("rejects a wildcard from a stack in another region when it is used", () => {
      const app = new App();
      const east1 = new Stack(app, "East1", {
        env: { account, region: "us-east-1" },
      });
      const east2 = new Stack(app, "East2", {
        env: { account, region: "us-east-2" },
      });
      const domain = new ExistingZoneDomain(east1, "Domain", {
        hostedZone: new PublicHostedZone(east1, "Zone", { zoneName }),
      });
      const obj = new DomainEndpoint(east2, "Www", { domain, name: "www" });

      expect(() => obj.certificate).toThrow("must be in us-east-2");
      expect(obj.edgeCertificate).toBe(domain.certificate);
    });

    test("accepts an edge certificate whose ARN is a token", () => {
      const stack = createStack("us-east-2");
      const edgeCertificate = Certificate.fromCertificateArn(
        stack,
        "Edge",
        new CfnParameter(stack, "EdgeArn").valueAsString
      );
      const obj = importDomain(stack).addEndpoint("www", { edgeCertificate });

      expect(obj.edgeCertificate).toBe(edgeCertificate);
    });

    test("region-agnostic stacks require an edge certificate", () => {
      const stack = createStack();
      const domain = new ExistingZoneDomain(stack, "Domain", {
        hostedZone: new PublicHostedZone(stack, "Zone", { zoneName }),
      });
      const certificate = importCertificate(stack, "us-east-2", "custom");
      const edgeCertificate = importCertificate(stack, "us-east-1", "edge");

      expect(() => domain.addEndpoint("api").edgeCertificate).toThrow(
        "An edge certificate in us-east-1 is required"
      );
      expect(
        domain.addEndpoint("www", { certificate, edgeCertificate })
          .edgeCertificate
      ).toBe(edgeCertificate);
    });
  });

  describe("#pointTo", () => {
    const aliasTarget: IAliasRecordTarget = {
      bind: () => ({ dnsName: "target.example.net", hostedZoneId: "Z999" }),
    };

    test("creates A and AAAA alias records by default", () => {
      const stack = createStack("us-east-1");
      importDomain(stack)
        .addEndpoint("www", {
          aliases: [alias],
          certificate: importCertificate(stack, "us-east-1", "custom"),
        })
        .pointTo(RecordTarget.fromAlias(aliasTarget));

      const template = Template.fromStack(stack);
      template.resourceCountIs("AWS::Route53::RecordSet", 2);
      for (const type of ["A", "AAAA"]) {
        template.hasResourceProperties("AWS::Route53::RecordSet", {
          Name: `${fqdn}.`,
          Type: type,
          HostedZoneId: "Z123456",
          AliasTarget: { DNSName: "target.example.net", HostedZoneId: "Z999" },
          TTL: Match.absent(),
        });
      }
    });

    test.each([
      [DnsRecordType.A, "192.0.2.1"],
      [DnsRecordType.AAAA, "2001:db8::1"],
      [DnsRecordType.CNAME, "target.example.net"],
    ])("creates a single %s record", (dnsRecordType, value) => {
      const stack = createStack("us-east-1");
      importDomain(stack)
        .addEndpoint("www")
        .pointTo(RecordTarget.fromValues(value), {
          dnsRecordType,
          ttl: Duration.minutes(5),
        });

      const template = Template.fromStack(stack);
      template.resourceCountIs("AWS::Route53::RecordSet", 1);
      template.hasResourceProperties("AWS::Route53::RecordSet", {
        Name: `${fqdn}.`,
        Type: dnsRecordType,
        ResourceRecords: [value],
        TTL: "300",
      });
    });

    test("rejects invalid targets", () => {
      const obj = importDomain(createStack("us-east-1")).addEndpoint("www");
      const dnsRecordType = DnsRecordType.CNAME;

      expect(() =>
        obj.pointTo(RecordTarget.fromAlias(aliasTarget), { dnsRecordType })
      ).toThrow("exactly one value");
      expect(() =>
        obj.pointTo(RecordTarget.fromValues("a", "b"), { dnsRecordType })
      ).toThrow("exactly one value");
      expect(() =>
        obj.pointTo(RecordTarget.fromIpAddresses("192.0.2.1"))
      ).toThrow("Only an alias");
    });

    test("ignores other records in the endpoint", () => {
      const stack = createStack("us-east-1");
      const obj = importDomain(stack).addEndpoint("www");
      new TxtRecord(obj, "Verification", {
        zone: obj.domain.hostedZone,
        recordName: `${fqdn}.`,
        values: ["verified"],
      });
      obj.pointTo(RecordTarget.fromAlias(aliasTarget));

      Template.fromStack(stack).resourceCountIs("AWS::Route53::RecordSet", 3);
    });

    test("rejects a second target", () => {
      const obj = importDomain(createStack("us-east-1")).addEndpoint("www");
      obj.pointTo(RecordTarget.fromAlias(aliasTarget));

      expect(() =>
        obj.pointTo(RecordTarget.fromValues("target.example.net"), {
          dnsRecordType: DnsRecordType.CNAME,
        })
      ).toThrow(`${fqdn} already has a target`);
    });
  });

  describe("#fromContext", () => {
    function fromContext(region: string, context: Record<string, unknown>) {
      const stack = createStack(region, context);
      return DomainEndpoint.fromContext(stack, "Www", {
        domain: importDomain(stack),
        name: "www",
      });
    }

    test("uses the wildcard without any context values", () => {
      const obj = fromContext("us-east-1", {});

      expect(obj.aliases).toEqual([]);
      expect(obj.certificate).toBe(obj.domain.certificate);
    });

    test("uses the aliases and certificates", () => {
      const obj = fromContext("us-east-2", {
        [`CustomDomain-${fqdn}`]: alias,
        [`CustomCertificate-${fqdn}`]: arn("us-east-2", "custom"),
        [`CustomEdgeCertificate-${fqdn}`]: arn("us-east-1", "edge"),
      });

      expect(obj.aliases).toEqual([alias]);
      expect(obj.certificate.certificateArn).toBe(arn("us-east-2", "custom"));
      expect(obj.edgeCertificate.certificateArn).toBe(arn("us-east-1", "edge"));
    });

    test("uses the aliases with only an edge certificate", () => {
      const obj = fromContext("us-east-2", {
        [`CustomDomain-${fqdn}`]: alias,
        [`CustomEdgeCertificate-${fqdn}`]: arn("us-east-1", "edge"),
      });

      expect(obj.aliases).toEqual([alias]);
      expect(obj.edgeCertificate.certificateArn).toBe(arn("us-east-1", "edge"));
    });

    test.each([
      ["a string", " a.example.org, b.example.org,"],
      ["an array", ["a.example.org", "b.example.org"]],
    ])("parses aliases from %s", (_, value) => {
      const obj = fromContext("us-east-1", {
        [`CustomDomain-${fqdn}`]: value,
        [`CustomCertificate-${fqdn}`]: arn("us-east-1", "custom"),
      });

      expect(obj.aliases).toEqual(["a.example.org", "b.example.org"]);
    });

    test("ignores an empty string", () => {
      const obj = fromContext("us-east-1", { [`CustomDomain-${fqdn}`]: "" });
      expect(obj.aliases).toEqual([]);
    });

    test("requires a certificate for aliases", () => {
      expect(() =>
        fromContext("us-east-1", { [`CustomDomain-${fqdn}`]: alias })
      ).toThrow(`A certificate is required for ${fqdn}`);
    });

    test("rejects a domain name that is a token", () => {
      const stack = createStack("us-east-1");
      const domain = importDomain(
        stack,
        new CfnParameter(stack, "ZoneName").valueAsString
      );
      expect(() =>
        DomainEndpoint.fromContext(stack, "Www", { domain, name: "www" })
      ).toThrow("must be known during synthesis");
    });
  });
});
