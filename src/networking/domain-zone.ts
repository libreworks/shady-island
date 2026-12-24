import { Duration, RemovalPolicy } from "aws-cdk-lib";
import type { IRole } from "aws-cdk-lib/aws-iam";
import {
  CrossAccountZoneDelegationRecord,
  IHostedZone,
  IPublicHostedZone,
  PublicHostedZone,
  ZoneDelegationRecord,
} from "aws-cdk-lib/aws-route53";
import { Construct, IDependable } from "constructs";

/**
 * The result of binding a DomainZone to a scope.
 */
export interface DomainZoneConfig {
  /**
   * The hosted zone that contains records for the domain.
   */
  readonly hostedZone: IHostedZone;

  /**
   * The delegation from the parent zone.
   *
   * DNS validation of a certificate can't succeed until this exists.
   *
   * @default - the hosted zone needs no new delegation
   */
  readonly delegation?: IDependable;

  /**
   * The removal policy to apply to other resources created for the domain.
   *
   * @default - no removal policy is applied
   */
  readonly removalPolicy?: RemovalPolicy;
}

/**
 * Options for a hosted zone delegated from a parent zone in the same account.
 */
export interface DelegationOptions {
  /**
   * The parent/delegating hosted zone. The "zone name" is needed.
   */
  readonly parentHostedZone: IPublicHostedZone;

  /**
   * The subdomain in the parent hosted zone.
   */
  readonly subdomain: string;

  /**
   * The removal policy to apply.
   *
   * @default RemovalPolicy.DESTROY
   */
  readonly removalPolicy?: RemovalPolicy;
}

/**
 * Options for a hosted zone delegated from a parent zone in another account.
 */
export interface CrossAccountDelegationOptions {
  /**
   * The subdomain in the parent hosted zone.
   */
  readonly subdomain: string;

  /**
   * The hosted zone name in the parent account.
   */
  readonly parentHostedZoneName: string;

  /**
   * The hosted zone id in the parent account.
   *
   * @default - hosted zone ID will be looked up based on the zone name
   */
  readonly parentHostedZoneId?: string;

  /**
   * The delegation role in the parent account.
   */
  readonly delegationRole: IRole;

  /**
   * The resource record cache time to live (TTL).
   *
   * @default Duration.days(2)
   */
  readonly ttl?: Duration;

  /**
   * The removal policy to apply.
   *
   * @default RemovalPolicy.DESTROY
   */
  readonly removalPolicy?: RemovalPolicy;

  /**
   * Region from which to obtain temporary credentials.
   *
   * @default - the Route53 signing region in the current partition
   */
  readonly assumeRoleRegion?: string;
}

/**
 * The source of the hosted zone for a Domain.
 *
 * Use one of the static methods to choose between an existing hosted zone and a
 * new one that is delegated from a parent zone.
 */
export abstract class DomainZone {
  /**
   * Uses an existing hosted zone.
   *
   * @param hostedZone - The hosted zone that contains records for the domain.
   *
   * @returns The domain zone
   */
  public static fromHostedZone(hostedZone: IHostedZone): DomainZone {
    return new ExistingZone(hostedZone);
  }

  /**
   * Creates a hosted zone delegated from a parent zone in the same account.
   *
   * @param options - The delegation options.
   *
   * @returns The domain zone
   */
  public static fromDelegation(options: DelegationOptions): DomainZone {
    return new DelegatedZone(options);
  }

  /**
   * Creates a hosted zone delegated from a parent zone in another account.
   *
   * @param options - The delegation options.
   *
   * @returns The domain zone
   */
  public static fromCrossAccountDelegation(
    options: CrossAccountDelegationOptions
  ): DomainZone {
    return new CrossAccountDelegatedZone(options);
  }

  /**
   * Creates any resources this zone needs. The Domain construct calls this.
   *
   * @param scope - The scope in which to create the resources.
   *
   * @returns The hosted zone and how the domain should use it
   */
  public abstract bind(scope: Construct): DomainZoneConfig;
}

class ExistingZone extends DomainZone {
  public constructor(private readonly hostedZone: IHostedZone) {
    super();
  }

  public bind(_scope: Construct): DomainZoneConfig {
    return { hostedZone: this.hostedZone };
  }
}

// The construct IDs in the classes below determine the logical IDs of deployed
// resources. Changing one would replace the hosted zone or delegation record.

class DelegatedZone extends DomainZone {
  public constructor(private readonly options: DelegationOptions) {
    super();
  }

  public bind(scope: Construct): DomainZoneConfig {
    const { parentHostedZone, subdomain, removalPolicy } = this.options;

    const hostedZone = new PublicHostedZone(scope, "HostedZone", {
      zoneName: `${subdomain}.${parentHostedZone.zoneName}`,
    });
    const delegation = new ZoneDelegationRecord(scope, "Record", {
      recordName: subdomain,
      nameServers: hostedZone.hostedZoneNameServers!,
      zone: parentHostedZone,
    });

    if (removalPolicy) {
      hostedZone.applyRemovalPolicy(removalPolicy);
      delegation.applyRemovalPolicy(removalPolicy);
    }

    return { hostedZone, delegation, removalPolicy };
  }
}

class CrossAccountDelegatedZone extends DomainZone {
  public constructor(private readonly options: CrossAccountDelegationOptions) {
    super();
  }

  public bind(scope: Construct): DomainZoneConfig {
    const { subdomain, ...recordOptions } = this.options;
    const { parentHostedZoneName, removalPolicy } = recordOptions;

    const hostedZone = new PublicHostedZone(scope, "HostedZone", {
      zoneName: `${subdomain}.${parentHostedZoneName}`,
    });
    const delegation = new CrossAccountZoneDelegationRecord(
      scope,
      "Delegation",
      { ...recordOptions, delegatedZone: hostedZone }
    );

    if (removalPolicy) {
      hostedZone.applyRemovalPolicy(removalPolicy);
    }

    return { hostedZone, delegation, removalPolicy };
  }
}
