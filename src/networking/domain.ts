import { RemovalPolicy } from "aws-cdk-lib";
import {
  Certificate,
  CertificateValidation,
  ICertificate,
} from "aws-cdk-lib/aws-certificatemanager";
import { IHostedZone, ZoneDelegationRecord } from "aws-cdk-lib/aws-route53";
import { Construct, IConstruct } from "constructs";
import { DomainEndpoint, DomainEndpointOptions } from "./domain-endpoint";
import {
  CrossAccountDelegationOptions,
  DelegationOptions,
  DomainZone,
} from "./domain-zone";

/**
 * A DNS domain and its wildcard X.509 certificate.
 */
export interface IDomain extends IConstruct {
  /**
   * The fully-qualified domain name of the hosted zone.
   */
  readonly name: string;

  /**
   * The hosted zone that contains records for this domain.
   */
  readonly hostedZone: IHostedZone;

  /**
   * The wildcard certificate for resources in this domain.
   */
  readonly certificate: ICertificate;

  /**
   * Adds a named endpoint to this domain, such as a website or an API.
   *
   * @param name - The name of the endpoint inside the domain (e.g. "www"). This
   *   is also the ID of the new construct.
   * @param options - The endpoint options.
   *
   * @returns The new endpoint
   */
  addEndpoint(name: string, options?: DomainEndpointOptions): DomainEndpoint;
}

/**
 * A DNS domain and its wildcard X.509 certificate.
 */
export abstract class BaseDomain extends Construct implements IDomain {
  public abstract readonly name: string;
  public abstract readonly hostedZone: IHostedZone;
  public abstract readonly certificate: ICertificate;

  public addEndpoint(
    name: string,
    options?: DomainEndpointOptions
  ): DomainEndpoint {
    return new DomainEndpoint(this, name, { ...options, domain: this, name });
  }
}

/**
 * A domain in the Domain Name System
 */
export interface DomainAttributes {
  /**
   * The hosted zone that contains records for this domain.
   */
  readonly hostedZone: IHostedZone;

  /**
   * The wildcard certificate for resources in this domain.
   */
  readonly certificate: ICertificate;
}

/**
 * Constructor properties for Domain.
 */
export interface DomainProps {
  /**
   * The source of the hosted zone for this domain.
   *
   * Use one of the static methods of DomainZone to create this value.
   */
  readonly zone: DomainZone;
}

/**
 * Provides a domain using an existing hosted zone or a new, delegated one.
 *
 * This construct creates a new wildcard ACM certificate for the domain, along
 * with any resources needed by the provided zone.
 */
export class Domain extends BaseDomain {
  /**
   * Returns a domain using the provided attributes, without any new resources.
   *
   * @param scope - The scope in which to define this construct.
   * @param id - The scoped construct ID.
   * @param attrs - The provided attributes
   *
   * @returns The existing domain
   */
  public static fromDomainAttributes(
    scope: Construct,
    id: string,
    attrs: DomainAttributes
  ): IDomain {
    class Import extends BaseDomain {
      public readonly name = attrs.hostedZone.zoneName;
      public readonly hostedZone = attrs.hostedZone;
      public readonly certificate = attrs.certificate;
    }
    return new Import(scope, id);
  }

  public readonly name: string;
  public readonly hostedZone: IHostedZone;
  public readonly certificate: ICertificate;

  /**
   * Creates a new Domain.
   *
   * @param scope - The scope in which to define this construct.
   * @param id - The scoped construct ID.
   * @param props - Initialization properties for this construct.
   */
  public constructor(scope: Construct, id: string, props: DomainProps) {
    super(scope, id);

    const { hostedZone, delegation, removalPolicy } = props.zone.bind(this);

    this.name = hostedZone.zoneName;
    this.hostedZone = hostedZone;
    this.certificate = new Certificate(this, "Certificate", {
      domainName: `*.${hostedZone.zoneName}`,
      validation: CertificateValidation.fromDns(hostedZone),
    });

    // Make sure we don't try to create the certificate before the delegation.
    if (delegation) {
      this.certificate.node.addDependency(delegation);
    }

    if (removalPolicy) {
      this.certificate.applyRemovalPolicy(removalPolicy);
    }
  }
}

/**
 * Constructor properties for CrossAccountDelegationDomain.
 *
 * @deprecated - Use Domain with DomainZone.fromCrossAccountDelegation instead
 */
export interface CrossAccountDelegationDomainProps
  extends CrossAccountDelegationOptions {}

/**
 * Provides a domain using delegation from a parent zone in another account.
 *
 * This construct creates a new Route 53 hosted zone for the subdomain, a zone
 * delegation record, and a new wildcard ACM certificate for the subdomain.
 *
 * @deprecated - Use Domain with DomainZone.fromCrossAccountDelegation instead
 */
export class CrossAccountDelegationDomain extends Domain {
  public constructor(
    scope: Construct,
    id: string,
    props: CrossAccountDelegationDomainProps
  ) {
    super(scope, id, { zone: DomainZone.fromCrossAccountDelegation(props) });
  }
}

/**
 * Constructor properties for DelegationDomain.
 *
 * @deprecated - Use Domain with DomainZone.fromDelegation instead
 */
export interface DelegationDomainProps extends DelegationOptions {}

/**
 * Provides a domain using delegation from a parent zone in the same account.
 *
 * This construct creates a new Route 53 hosted zone for the subdomain, a zone
 * delegation record, and a new wildcard ACM certificate for the subdomain.
 *
 * @deprecated - Use Domain with DomainZone.fromDelegation instead
 */
export class DelegationDomain extends Domain {
  public constructor(
    scope: Construct,
    id: string,
    props: DelegationDomainProps
  ) {
    super(scope, id, { zone: DomainZone.fromDelegation(props) });
  }

  /**
   * Applies a removal policy to the hosted zone, certificate, and record.
   *
   * @param policy - The removal policy to apply.
   *
   * @deprecated - Use the removalPolicy option of DomainZone.fromDelegation
   */
  public applyRemovalPolicy(policy: RemovalPolicy) {
    const record = this.node.findChild("Record") as ZoneDelegationRecord;
    this.hostedZone.applyRemovalPolicy(policy);
    this.certificate.applyRemovalPolicy(policy);
    record.applyRemovalPolicy(policy);
  }
}

/**
 * Constructor properties for ExistingZoneDomain.
 *
 * @deprecated - Use Domain with DomainZone.fromHostedZone instead
 */
export interface ExistingZoneDomainProps {
  /**
   * The hosted zone that contains records for this domain.
   */
  readonly hostedZone: IHostedZone;
}

/**
 * Provides a domain using an existing hosted zone.
 *
 * This construct will create a new wildcard ACM certificate using the existing
 * hosted zone name.
 *
 * @deprecated - Use Domain with DomainZone.fromHostedZone instead
 */
export class ExistingZoneDomain extends Domain {
  public constructor(
    scope: Construct,
    id: string,
    props: ExistingZoneDomainProps
  ) {
    super(scope, id, { zone: DomainZone.fromHostedZone(props.hostedZone) });
  }
}
