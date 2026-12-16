import { Arn, ArnFormat, Duration, Stack, Token } from "aws-cdk-lib";
import { Certificate, ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import { RecordSet, RecordTarget, RecordType } from "aws-cdk-lib/aws-route53";
import { Construct } from "constructs";
import type { IDomain } from "./domain";

/**
 * The region where CloudFront requires its certificates to live.
 */
const EDGE_REGION = "us-east-1";

const DNS_LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Whether a value is a lowercase hostname, optionally with a leading wildcard.
 */
function isHostname(value: string): boolean {
  const labels = value.replace(/^\*\./, "").split(".");
  return labels.length > 1 && labels.every((label) => DNS_LABEL.test(label));
}

/**
 * The type of DNS records that direct traffic to the target of an endpoint.
 */
export enum DnsRecordType {
  /**
   * An A record.
   */
  A = "A",

  /**
   * An AAAA record.
   */
  AAAA = "AAAA",

  /**
   * Both an A and AAAA record.
   */
  A_AAAA = "A, AAAA",

  /**
   * A CNAME record.
   */
  CNAME = "CNAME",
}

const RECORD_TYPES: Readonly<Record<DnsRecordType, readonly RecordType[]>> = {
  [DnsRecordType.A]: [RecordType.A],
  [DnsRecordType.AAAA]: [RecordType.AAAA],
  [DnsRecordType.A_AAAA]: [RecordType.A, RecordType.AAAA],
  [DnsRecordType.CNAME]: [RecordType.CNAME],
};

/**
 * Options for the DNS records of an endpoint.
 */
export interface PointToOptions {
  /**
   * The type of DNS records to create.
   *
   * @default DnsRecordType.A_AAAA
   */
  readonly dnsRecordType?: DnsRecordType;

  /**
   * The resource record cache time to live (TTL).
   *
   * This value has no effect if the target is an alias.
   *
   * @default Duration.minutes(30)
   */
  readonly ttl?: Duration;
}

/**
 * Options for adding an endpoint to a domain.
 */
export interface DomainEndpointOptions {
  /**
   * Any custom hostnames in addition to the one inside the domain.
   *
   * Each one must be unique and in lowercase.
   *
   * Whoever controls the DNS for these hostnames is responsible for creating
   * the records that point to this endpoint (e.g. a CNAME record).
   *
   * @default - no custom hostnames
   */
  readonly aliases?: string[];

  /**
   * The certificate for this endpoint, in the same region as the stack.
   *
   * It should contain the hostname inside the domain as well as all of the
   * aliases. If there are any aliases, you must provide this certificate, the
   * `edgeCertificate`, or both.
   *
   * @default - the wildcard certificate of the domain if there are no aliases
   */
  readonly certificate?: ICertificate;

  /**
   * The certificate for a CloudFront distribution, which must be in us-east-1.
   *
   * It should contain the same hostnames as the `certificate` option.
   *
   * @default - the certificate for this endpoint, if it is in us-east-1
   */
  readonly edgeCertificate?: ICertificate;
}

/**
 * Constructor properties for DomainEndpoint.
 */
export interface DomainEndpointProps extends DomainEndpointOptions {
  /**
   * The domain that contains this endpoint.
   */
  readonly domain: IDomain;

  /**
   * The name of this endpoint inside the domain (e.g. "www").
   *
   * This must be a single DNS label in lowercase, because a wildcard
   * certificate doesn't match any deeper than that.
   */
  readonly name: string;
}

/**
 * Options for creating an endpoint from context values.
 */
export interface DomainEndpointContextOptions {
  /**
   * The domain that contains this endpoint.
   */
  readonly domain: IDomain;

  /**
   * The name of this endpoint inside the domain (e.g. "www").
   */
  readonly name: string;
}

/**
 * Gets the region in the ARN of a certificate, if it's known during synthesis.
 *
 * The `env` property of an imported certificate can't be used for this purpose;
 * it always contains the region of the stack.
 */
function findArnRegion({ certificateArn }: ICertificate): string | undefined {
  return Token.isUnresolved(certificateArn)
    ? undefined
    : Arn.split(certificateArn, ArnFormat.SLASH_RESOURCE_NAME).region;
}

/**
 * Gets the region of a certificate, falling back to the region of its stack.
 */
function findRegion(certificate: ICertificate): string {
  return findArnRegion(certificate) ?? certificate.env.region;
}

function validateRegion(label: string, region: string, actual?: string) {
  const isKnown = !Token.isUnresolved(region) && !Token.isUnresolved(actual);
  if (actual && isKnown && actual !== region) {
    throw new Error(`${label} must be in ${region}, but it is in ${actual}`);
  }
}

function validateAliases(fqdn: string, aliases: readonly string[]) {
  for (const alias of aliases) {
    if (!Token.isUnresolved(alias) && !isHostname(alias)) {
      throw new Error(`The alias must be a lowercase hostname: "${alias}"`);
    }
  }
  if (new Set([fqdn, ...aliases]).size <= aliases.length) {
    throw new Error(`The hostnames for ${fqdn} contain a duplicate`);
  }
}

/**
 * Parses a context value that's either an array or a comma-separated string.
 */
function parseAliases(value: unknown): string[] {
  const items = Array.isArray(value) ? value : String(value ?? "").split(",");
  return items.map((v) => String(v).trim()).filter(Boolean);
}

/**
 * A named endpoint inside a domain, such as a website or an API.
 *
 * An endpoint always has a hostname inside its domain. It can also have custom
 * hostnames in domains that someone else controls, along with the certificates
 * that contain them. This construct is the parent of the Route 53 records that
 * direct traffic to the resource serving the endpoint.
 */
export class DomainEndpoint extends Construct {
  /**
   * Creates an endpoint using custom hostnames and certificates from context.
   *
   * For an endpoint whose hostname is www.example.com, this method looks for
   * these context values, all of which are optional:
   *
   * - "CustomDomain-www.example.com" – The aliases, either as an array or a
   *   comma-separated string.
   * - "CustomCertificate-www.example.com" – The ARN of the ACM certificate in
   *   the same region as the stack.
   * - "CustomEdgeCertificate-www.example.com" – The ARN of the ACM certificate
   *   in us-east-1.
   *
   * @param scope - The scope in which to define this construct.
   * @param id - The scoped construct ID.
   * @param options - The domain and the name of the endpoint.
   *
   * @returns The new endpoint
   *
   * @throws Error if the name of the domain is an unresolved token.
   */
  public static fromContext(
    scope: Construct,
    id: string,
    options: DomainEndpointContextOptions
  ): DomainEndpoint {
    const { domain, name } = options;
    const fqdn = `${name}.${domain.name}`;
    if (Token.isUnresolved(fqdn)) {
      throw new Error(
        "The domain name must be known during synthesis to find context values"
      );
    }

    const find = (prefix: string) =>
      scope.node.tryGetContext(`${prefix}-${fqdn.toLowerCase()}`);
    const importCertificate = (prefix: string) => {
      const arn = find(prefix);
      return arn
        ? Certificate.fromCertificateArn(scope, `${id}${prefix}`, String(arn))
        : undefined;
    };

    return new DomainEndpoint(scope, id, {
      domain,
      name,
      aliases: parseAliases(find("CustomDomain")),
      certificate: importCertificate("CustomCertificate"),
      edgeCertificate: importCertificate("CustomEdgeCertificate"),
    });
  }

  /**
   * The domain that contains this endpoint.
   */
  public readonly domain: IDomain;

  /**
   * The fully-qualified domain name of this endpoint inside the domain.
   */
  public readonly fqdn: string;

  readonly #aliases: readonly string[];
  readonly #customCertificate?: ICertificate;
  readonly #customEdgeCertificate?: ICertificate;

  /**
   * Creates a new DomainEndpoint.
   *
   * @param scope - The scope in which to define this construct.
   * @param id - The scoped construct ID.
   * @param props - Initialization properties for this construct.
   *
   * @throws Error if the name isn't a single DNS label, if an alias is invalid
   *   or a duplicate, if there are aliases without any certificate, or if a
   *   certificate is in the wrong region.
   */
  public constructor(scope: Construct, id: string, props: DomainEndpointProps) {
    super(scope, id);

    const { domain, name, aliases = [], certificate, edgeCertificate } = props;

    if (!Token.isUnresolved(name) && !DNS_LABEL.test(name)) {
      throw new Error(
        `The name must be a single lowercase DNS label: "${name}"`
      );
    }

    this.domain = domain;
    this.fqdn = `${name}.${domain.name}`;

    validateAliases(this.fqdn, aliases);
    if (aliases.length > 0 && !certificate && !edgeCertificate) {
      throw new Error(
        `A certificate is required for ${this.fqdn} because it has aliases`
      );
    }
    validateRegion(
      `The certificate for ${this.fqdn}`,
      Stack.of(this).region,
      certificate && findArnRegion(certificate)
    );
    validateRegion(
      `The edge certificate for ${this.fqdn}`,
      EDGE_REGION,
      edgeCertificate && findArnRegion(edgeCertificate)
    );

    this.#aliases = [...aliases];
    this.#customCertificate = certificate;
    this.#customEdgeCertificate = edgeCertificate;
  }

  /**
   * Any custom hostnames in addition to the FQDN.
   */
  public get aliases(): string[] {
    return [...this.#aliases];
  }

  /**
   * The first alias, otherwise the FQDN.
   */
  public get canonicalName(): string {
    return this.#aliases[0] ?? this.fqdn;
  }

  /**
   * All hostnames for this endpoint: the FQDN followed by any aliases.
   */
  public get hostnames(): string[] {
    return [this.fqdn, ...this.#aliases];
  }

  /**
   * The HTTPS URLs for all hostnames of this endpoint.
   */
  public get urls(): string[] {
    return this.hostnames.map((hostname) => `https://${hostname}`);
  }

  /**
   * The certificate for this endpoint, in the same region as the stack.
   *
   * This is the custom certificate if there is one, otherwise the wildcard
   * certificate of the domain.
   *
   * @throws Error if there are aliases but only an edge certificate, because
   *   the wildcard certificate doesn't contain the aliases. Also if the
   *   wildcard certificate is needed but it's in a different region.
   */
  public get certificate(): ICertificate {
    if (this.#customCertificate) {
      return this.#customCertificate;
    }
    if (this.#aliases.length > 0) {
      throw new Error(
        `A certificate in the region of the stack is required for ${this.fqdn} because it has aliases`
      );
    }
    return this.#findWildcard();
  }

  /**
   * The certificates for a load balancer, in the same region as the stack.
   *
   * The wildcard certificate of the domain is first, followed by the custom
   * certificate if there is one. Both can match the same hostname, but the
   * wildcard certificate is always included because ACM only renews a
   * certificate automatically while an AWS resource is using it.
   *
   * @throws Error if there are aliases but only an edge certificate, because
   *   the wildcard certificate doesn't contain the aliases. Also if the
   *   wildcard certificate is in a different region.
   */
  public get regionalCertificates(): ICertificate[] {
    return [...new Set([this.#findWildcard(), this.certificate])];
  }

  /**
   * The certificate for a CloudFront distribution (always in us-east-1).
   *
   * @throws Error if there is no edge certificate and the certificate for this
   *   endpoint isn't known to be in us-east-1.
   */
  public get edgeCertificate(): ICertificate {
    if (this.#customEdgeCertificate) {
      return this.#customEdgeCertificate;
    }
    const certificate = this.#customCertificate ?? this.domain.certificate;
    if (findRegion(certificate) !== EDGE_REGION) {
      throw new Error(
        `An edge certificate in ${EDGE_REGION} is required for ${this.fqdn}`
      );
    }
    return certificate;
  }

  /**
   * Creates the DNS records that direct traffic to a target.
   *
   * This method only creates records for the FQDN, not for any aliases. You can
   * use this endpoint as the scope of any other records, like a TXT record.
   *
   * @param target - The resource or values to which the records will point.
   * @param options - The DNS record options.
   *
   * @throws Error if this endpoint already has a target, or if the target isn't
   *   valid for the type of record.
   */
  public pointTo(target: RecordTarget, options?: PointToOptions): void {
    const { dnsRecordType = DnsRecordType.A_AAAA, ttl } = options ?? {};

    const hasTarget = Object.values(RECORD_TYPES)
      .flat()
      .some((recordType) => this.node.tryFindChild(recordType));
    if (hasTarget) {
      throw new Error(`${this.fqdn} already has a target`);
    }
    if (dnsRecordType === DnsRecordType.CNAME && target.values?.length !== 1) {
      throw new Error(
        "A CNAME record requires exactly one value, not an alias"
      );
    }
    if (dnsRecordType === DnsRecordType.A_AAAA && !target.aliasTarget) {
      throw new Error(
        "Only an alias can be the target of both A and AAAA records; specify another dnsRecordType"
      );
    }

    for (const recordType of RECORD_TYPES[dnsRecordType]) {
      new RecordSet(this, recordType, {
        zone: this.domain.hostedZone,
        recordName: `${this.fqdn}.`,
        recordType,
        target,
        ttl,
      });
    }
  }

  /**
   * Gets the wildcard certificate, if it's in the same region as the stack.
   */
  #findWildcard(): ICertificate {
    const { certificate, name } = this.domain;
    validateRegion(
      `The wildcard certificate for ${name}`,
      Stack.of(this).region,
      findRegion(certificate)
    );
    return certificate;
  }
}
