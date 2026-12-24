# Networking

These constructs and classes relate to networking: IP addresses, network interfaces, DNS domains, and load balancers.

- `Address` – A class that represents an IPv4 or IPv6 address (or range of addresses)
- Domains
  - `Domain` – A hosted zone with a wildcard certificate
  - `DomainZone` – The source of the hosted zone for a `Domain`: an existing one, or a new one delegated from a parent zone
  - `DomainEndpoint` – A named endpoint inside a domain, with optional custom hostnames and certificates
- `ElasticIp` – An EC2 Elastic IP address
- `NetworkInterface` – An Elastic Network Interface
- `SingletonLaunchTemplate` – A launch template bound to a single Elastic Network Interface
- `WebLoadBalancing` – A public-facing Application Load Balancer with an HTTPS listener
- `SecretHttpHeader` – A secret HTTP header that a load balancer can require for every request

## Address

The `Address` class represents an IPv4 or IPv6 address, or a range of addresses in CIDR notation. Other parts of this library use it, like the instance firewall.

`Address` has four static methods: `ipv4`, `ipv6`, `anyIpv4`, and `anyIpv6`. The `ipv4` and `ipv6` methods validate the address and netmask, unless the value is an unresolved token.

```typescript
import { Address } from "shady-island/lib/networking";

const single = Address.ipv4("192.168.1.10");
const range = Address.ipv6("2001:db8::/32");
const everything = Address.anyIpv4(); // 0.0.0.0/0

range.isIpv6(); // true
everything.isAny(); // true
String(single); // "192.168.1.10"

Address.ipv4("10.0.0.0/33"); // throws an Error
```

## Domains

The `Domain` construct creates or uses a Route 53 hosted zone and creates a wildcard ACM certificate for it (e.g. `*.dev.example.com`), validated using DNS. It implements `IDomain`, which has three properties: `name`, `hostedZone`, and `certificate`. It also has an `addEndpoint` method.

This makes it easy to give a whole workload its own subdomain. The certificate can be used by load balancers and CloudFront distributions throughout the workload.

The `zone` property determines where the hosted zone comes from. Use one of the static methods of `DomainZone` to provide it.

### `DomainZone.fromDelegation(options)`

Creates a new hosted zone for a subdomain when the parent hosted zone is in the same AWS account. It also creates the `NS` record in the parent zone.

```typescript
import { PublicHostedZone } from "aws-cdk-lib/aws-route53";
import { Domain, DomainZone } from "shady-island/lib/networking";

declare const parentHostedZone: PublicHostedZone; // example.com

const domain = new Domain(stack, "Domain", {
  zone: DomainZone.fromDelegation({
    parentHostedZone,
    subdomain: "dev",
  }),
});
// domain.name === "dev.example.com"
// domain.hostedZone instanceof IHostedZone
// domain.certificate instanceof ICertificate
```

### `DomainZone.fromCrossAccountDelegation(options)`

Creates a new hosted zone for a subdomain when the parent hosted zone is in a different AWS account. You must provide an IAM role in the parent account that this account is allowed to assume to create the `NS` record. See [the CDK documentation](https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_route53.CrossAccountZoneDelegationRecord.html) for more details about that role.

```typescript
import { Role } from "aws-cdk-lib/aws-iam";
import { Domain, DomainZone } from "shady-island/lib/networking";

const delegationRole = Role.fromRoleArn(
  stack,
  "DelegationRole",
  "arn:aws:iam::123456789012:role/Route53DelegationRole"
);

const domain = new Domain(stack, "Domain", {
  zone: DomainZone.fromCrossAccountDelegation({
    subdomain: "dev",
    parentHostedZoneName: "example.com",
    delegationRole,
  }),
});
```

### `DomainZone.fromHostedZone(hostedZone)`

Uses a hosted zone that you already have. The domain only creates the wildcard certificate.

```typescript
import { HostedZone } from "aws-cdk-lib/aws-route53";
import { Domain, DomainZone } from "shady-island/lib/networking";

const hostedZone = HostedZone.fromLookup(stack, "Zone", {
  domainName: "example.com",
});

const domain = new Domain(stack, "Domain", {
  zone: DomainZone.fromHostedZone(hostedZone),
});
```

### `Domain.fromDomainAttributes(scope, id, attrs)`

If you already have both the hosted zone _and_ the certificate, this static method returns an `IDomain` without creating anything.

```typescript
const domain = Domain.fromDomainAttributes(stack, "Domain", {
  hostedZone,
  certificate,
});
```

### Deprecated constructs

The `DelegationDomain`, `CrossAccountDelegationDomain`, and `ExistingZoneDomain` constructs are deprecated. Replace each one with a `Domain` that has the same scope and construct ID, and pass the same options to the matching `DomainZone` method. The logical IDs stay the same, so CloudFormation won't replace any resources.

| Deprecated                     | Replacement                             |
| ------------------------------ | --------------------------------------- |
| `DelegationDomain`             | `DomainZone.fromDelegation`             |
| `CrossAccountDelegationDomain` | `DomainZone.fromCrossAccountDelegation` |
| `ExistingZoneDomain`           | `DomainZone.fromHostedZone`             |

### `.addEndpoint(name, options)`

Every domain has an `addEndpoint` method, which creates a `DomainEndpoint` inside the domain. The name is also the construct ID.

```typescript
declare const domain: IDomain; // dev.example.com

const api = domain.addEndpoint("api");
// api.fqdn === "api.dev.example.com"
// api.certificate === domain.certificate
```

## DomainEndpoint

The `DomainEndpoint` construct represents a single website or API inside a domain. It keeps track of the hostnames and certificates for the endpoint.

This is useful when you have custom domains whose DNS is outside AWS. The endpoint always has a hostname inside your domain (e.g. `www.dev.example.com`), and the external DNS zone can contain a CNAME record that points to it. You provide the custom hostnames as `aliases`, along with an ACM certificate that contains the hostname inside your domain _and_ all of the aliases. Each endpoint in a domain can have different aliases and certificates.

```typescript
import { Certificate } from "aws-cdk-lib/aws-certificatemanager";
import { Distribution } from "aws-cdk-lib/aws-cloudfront";
import { RecordTarget } from "aws-cdk-lib/aws-route53";
import { CloudFrontTarget } from "aws-cdk-lib/aws-route53-targets";

const certificate = Certificate.fromCertificateArn(
  stack,
  "WwwCertificate",
  "arn:aws:acm:us-east-1:123456789012:certificate/www"
);

const www = domain.addEndpoint("www", {
  aliases: ["www.example.org"],
  certificate,
});

const distribution = new Distribution(stack, "Distribution", {
  defaultBehavior: { origin },
  domainNames: www.hostnames,
  certificate: www.edgeCertificate,
});
www.pointTo(RecordTarget.fromAlias(new CloudFrontTarget(distribution)));
```

The following properties are available for the hostnames:

- `fqdn`: the hostname inside the domain
- `aliases`: the custom hostnames
- `hostnames`: the `fqdn` followed by the `aliases`
- `canonicalName`: the first alias, or the `fqdn` if there aren't any
- `urls`: the HTTPS URL of every hostname

The name of the endpoint and its aliases must be in lowercase, because browsers use lowercase hostnames in the `Origin` header. Each alias must be a unique hostname, not a URL.

A CNAME record can't exist at the apex of a zone. If one of the aliases is an apex domain (e.g. `example.org`), its DNS provider must support something equivalent, like an `ALIAS` record. Some DNS hosts call this an "ANAME" record.

An endpoint and its records are in the same stack as the domain. If the domain is in a different stack than the resource serving the endpoint, use the constructor instead of `addEndpoint` to avoid a circular dependency between the stacks.

```typescript
import { DomainEndpoint } from "shady-island/lib/networking";

const www = new DomainEndpoint(stack, "Www", { domain, name: "www" });
```

### Certificates

There are three properties for certificates, depending on what serves the endpoint.

- `certificate`: A single certificate, for resources like an API Gateway custom domain. This is the custom certificate, or the domain's wildcard certificate if you didn't provide one.
- `regionalCertificates`: The domain's wildcard certificate followed by any custom certificate, for load balancers.
- `edgeCertificate`: The certificate for CloudFront, which must be in `us-east-1`.

If your stack is in `us-east-1`, the `edgeCertificate` is the same as the `certificate`. In any other region, or if the region of the stack is unknown, you must provide the `edgeCertificate` option. If you don't, reading the property throws an Error. You can ignore it if you don't use CloudFront.

If there are any aliases, you must provide the `certificate` option, the `edgeCertificate` option, or both. An endpoint that's only served by CloudFront, like a static website in S3, just needs the `edgeCertificate`.

```typescript
declare const edgeCertificate: ICertificate; // in us-east-1

const site = domain.addEndpoint("static", {
  aliases: ["static.example.org"],
  edgeCertificate,
});
// site.edgeCertificate === edgeCertificate
// site.certificate throws an Error
```

In this case, reading `certificate` or `regionalCertificates` throws an Error, because the wildcard certificate doesn't contain the aliases. A load balancer behind CloudFront needs a certificate that contains the aliases if CloudFront forwards the `Host` header and uses the load balancer's own DNS name as the origin. If the wildcard certificate is enough for your load balancer, use `domain.certificate` instead.

The `regionalCertificates` can include two certificates that match the same hostname. For example, `www.dev.example.com` matches both the wildcard certificate and the custom one. This is intentional: ACM only renews a DNS-validated certificate automatically while it's in use by another AWS service. If every endpoint used only its custom certificate, nothing would use the wildcard certificate, and it would eventually expire. Attaching it to the load balancer keeps it eligible for renewal.

If you don't have a load balancer, make sure that something else uses the domain's wildcard certificate.

The wildcard certificate must be in the same region as the endpoint's stack to be used there. If it isn't, reading `regionalCertificates` throws an Error, and so does reading `certificate` when there's no custom certificate.

Several endpoints can share a load balancer. They all include the same wildcard certificate, so remove the duplicates.

```typescript
const web = new WebLoadBalancing(stack, "LoadBalancing", {
  vpc,
  certificates: [
    ...new Set([...www.regionalCertificates, ...api.regionalCertificates]),
  ],
  requireKnownHostname: true,
});
```

### `.pointTo(target, options)`

The `pointTo` method creates the Route 53 records for the hostname inside the domain. It never creates records for the aliases. You can only call it once per endpoint.

By default, it creates an `A` and an `AAAA` record, which requires an alias target. You can choose something else with the `dnsRecordType` option: `A`, `AAAA`, `A_AAAA`, or `CNAME`.

```typescript
import { Duration } from "aws-cdk-lib";
import { DnsRecordType } from "shady-island/lib/networking";

api.pointTo(RecordTarget.fromValues("api.example.net"), {
  dnsRecordType: DnsRecordType.CNAME,
  ttl: Duration.minutes(5),
});
```

You can use the endpoint as the scope for any other records.

```typescript
import { TxtRecord } from "aws-cdk-lib/aws-route53";

new TxtRecord(www, "Verification", {
  zone: domain.hostedZone,
  recordName: `${www.fqdn}.`,
  values: ["example-site-verification=abc123"],
});
```

### `DomainEndpoint.fromContext`

The static `fromContext` method gets the aliases and certificates from context values, so you can change them without changing any code.

```typescript
const www = DomainEndpoint.fromContext(stack, "Www", { domain, name: "www" });
```

The name of each context value ends with the hostname inside the domain, in lowercase. All of them are optional, but at least one of the certificates is required if there are aliases.

```json
{
  "CustomDomain-www.dev.example.com": "www.example.org,www.example.net",
  "CustomCertificate-www.dev.example.com": "arn:aws:acm:us-east-2:123456789012:certificate/regional",
  "CustomEdgeCertificate-www.dev.example.com": "arn:aws:acm:us-east-1:123456789012:certificate/edge"
}
```

The `CustomDomain` value can be an array or a comma-separated string.

### Example: Cross-Origin Requests

Each endpoint knows all of its own URLs, so you can use one endpoint to configure another. In this example, the stack is in `us-east-1`. The `www` endpoint has its own alias and certificate, while the `api` endpoint uses the domain's wildcard certificate, which also keeps that certificate eligible for renewal. The CloudFront distribution for `api` uses the URLs of `www` as its allowed CORS origins, so pages served by `www` can make requests to `api`.

```typescript
import { ICertificate } from "aws-cdk-lib/aws-certificatemanager";
import {
  AllowedMethods,
  CachePolicy,
  Distribution,
  IOrigin,
  OriginRequestPolicy,
  ResponseHeadersPolicy,
} from "aws-cdk-lib/aws-cloudfront";
import { RecordTarget } from "aws-cdk-lib/aws-route53";
import { CloudFrontTarget } from "aws-cdk-lib/aws-route53-targets";

declare const wwwCertificate: ICertificate; // in us-east-1
declare const wwwOrigin: IOrigin;
declare const apiOrigin: IOrigin;

const www = domain.addEndpoint("www", {
  aliases: ["www.example.org"],
  certificate: wwwCertificate,
});
const api = domain.addEndpoint("api");

const wwwDistribution = new Distribution(stack, "WwwDistribution", {
  defaultBehavior: { origin: wwwOrigin },
  domainNames: www.hostnames,
  certificate: www.edgeCertificate,
});
www.pointTo(RecordTarget.fromAlias(new CloudFrontTarget(wwwDistribution)));

const responseHeadersPolicy = new ResponseHeadersPolicy(stack, "ApiHeaders", {
  corsBehavior: {
    // ["https://www.dev.example.com", "https://www.example.org"]
    accessControlAllowOrigins: www.urls,
    accessControlAllowMethods: ["ALL"],
    accessControlAllowHeaders: ["Authorization", "Content-Type"],
    accessControlAllowCredentials: false,
    originOverride: true,
  },
});
const apiDistribution = new Distribution(stack, "ApiDistribution", {
  defaultBehavior: {
    origin: apiOrigin,
    allowedMethods: AllowedMethods.ALLOW_ALL,
    cachePolicy: CachePolicy.CACHING_DISABLED,
    originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    responseHeadersPolicy,
  },
  domainNames: api.hostnames,
  certificate: api.edgeCertificate,
});
api.pointTo(RecordTarget.fromAlias(new CloudFrontTarget(apiDistribution)));
```

CloudFront adds the CORS headers to the responses, but it still forwards preflight `OPTIONS` requests to the origin. The API must respond to them with a successful status.

## ElasticIp

The AWS CDK has only the low-level `CfnEIP` construct for Elastic IP addresses. You can use the `ElasticIp` construct to create one with a removal policy, an ARN, and a `grant` method.

```typescript
import { RemovalPolicy } from "aws-cdk-lib";
import { ElasticIp } from "shady-island/lib/networking";

const eip = new ElasticIp(stack, "ElasticIp", {
  removalPolicy: RemovalPolicy.RETAIN,
});
// eip.allocationId, eip.publicIp, eip.elasticIpArn

eip.grant(role, "ec2:AssociateAddress", "ec2:DisassociateAddress");
```

You can import an existing Elastic IP with the static `fromAllocationId` or `fromElasticIpArn` methods.

## NetworkInterface

The AWS CDK has only the low-level `CfnNetworkInterface` construct for Elastic Network Interfaces (ENI). You can use the `NetworkInterface` construct to create one that's `IConnectable`, so you can manage its security groups the same way as other CDK constructs.

The `AddressingV4` and `AddressingV6` classes have static methods to choose how addresses are assigned: specific addresses, a number of automatic addresses, delegated prefixes, or a number of automatic delegated prefixes.

```typescript
import { Port } from "aws-cdk-lib/aws-ec2";
import {
  AddressingV4,
  AddressingV6,
  ElasticIp,
  NetworkInterface,
} from "shady-island/lib/networking";

const elasticIp = new ElasticIp(stack, "ElasticIp");

const eni = new NetworkInterface(stack, "NetworkInterface", {
  vpc,
  subnet: vpc.publicSubnets[0],
  ipv4: AddressingV4.privateAddress("10.0.0.10"),
  ipv6: AddressingV6.addressCount(1, true),
  elasticIp,
});
eni.connections.allowFromAnyIpv4(Port.HTTPS);
```

If you don't provide any security groups, a new one is created. If you provide an `elasticIp`, it's associated with the primary private IPv4 address of the interface.

You can import an existing ENI with the static `fromNetworkInterfaceAttributes` method.

## SingletonLaunchTemplate

The `SingletonLaunchTemplate` construct is a launch template bound to a single ENI. Since an ENI can only be attached to one instance at a time, this is useful for a server that must keep the same IP address (and Elastic IP) when it's replaced, while still letting an auto-scaling group replace it when it's unhealthy.

The `createAutoScalingGroup` method creates an auto-scaling group with a minimum and maximum of one instance, placed in the Availability Zone of the ENI's subnet.

```typescript
import { InstanceType, MachineImage } from "aws-cdk-lib/aws-ec2";
import { SingletonLaunchTemplate } from "shady-island/lib/networking";

declare const networkInterface: NetworkInterface;

const launchTemplate = new SingletonLaunchTemplate(stack, "LaunchTemplate", {
  networkInterface,
  instanceType: new InstanceType("t4g.small"),
  machineImage: MachineImage.latestAmazonLinux2023(),
});
const autoScalingGroup = launchTemplate.createAutoScalingGroup("Group", {
  vpc,
});
```

The security groups of the launch template are the security groups of the ENI.

## WebLoadBalancing

You can use the `WebLoadBalancing` construct to create a public-facing Application Load Balancer for web traffic. It creates:

- An internet-facing load balancer in the public subnets of the VPC, with HTTP/2 enabled
- An S3 bucket for the load balancer's access logs
- An HTTPS listener on port 443 using the certificates you provide

The listener is _not_ open to the world by default. You decide where traffic can come from (e.g. only CloudFront, or any address).

```typescript
import { Peer, Port } from "aws-cdk-lib/aws-ec2";
import { WebLoadBalancing } from "shady-island/lib/networking";

declare const domain: IDomain;

const web = new WebLoadBalancing(stack, "LoadBalancing", {
  vpc,
  certificates: [domain.certificate],
  requireKnownHostname: true,
  requireSecretHeader: true,
});
web.loadBalancer.connections.allowFrom(
  Peer.prefixList("pl-3b927c52"), // CloudFront origin-facing
  Port.HTTPS
);
```

The `requireKnownHostname` and `requireSecretHeader` options both protect the load balancer from requests that don't belong. If either is enabled, requests with an unknown `Host` header or a missing secret header receive an HTTP 421 Misdirected Request response.

### `.addTarget(id, target, options)`

The `addTarget` method creates a target group and adds it to the listener. It accepts all the properties of an `ApplicationTargetGroup`, plus two more: `hostnames` and `priority`.

```typescript
import { FargateService } from "aws-cdk-lib/aws-ecs";

declare const service: FargateService;

web.addTarget("Website", service, {
  hostnames: ["www.dev.example.com", "dev.example.com"],
});
```

If you leave these options undefined, `addTarget` uses the following defaults:

- `port`: 443
- `protocol`: HTTPS
- `deregistrationDelay`: the load balancer's idle timeout
- `healthCheck.path`: `/`
- `healthCheck.healthyThresholdCount`: 2
- `healthCheck.interval`: 30 seconds
- `healthCheck.timeout`: 29 seconds

If `requireKnownHostname` is enabled, you _must_ provide `hostnames`. Listener rule priorities are determined automatically, and a long list of hostnames is split across several rules, since a listener rule only supports five condition values.

## SecretHttpHeader

You can use the `SecretHttpHeader` construct to create a Secrets Manager secret that contains an HTTP header name and a random value. A reverse proxy, like CloudFront, sends the header with every request to the origin. The load balancer then rejects any request without it, so nobody can bypass the reverse proxy.

The `WebLoadBalancing` construct creates one for you if you enable `requireSecretHeader`. Otherwise, you can create one yourself.

```typescript
import { HttpOrigin } from "aws-cdk-lib/aws-cloudfront-origins";
import { SecretHttpHeader } from "shady-island/lib/networking";

const secretHeader = new SecretHttpHeader(stack, "SecretHeader");
// secretHeader.headerName === "X-Secret-Passphrase"

const origin = new HttpOrigin("origin.dev.example.com", {
  customHeaders: secretHeader.createOriginCustomHeaders(),
});
const condition = secretHeader.createListenerCondition();
```

You can use an existing secret with the static `fromSecret` method. The secret must be JSON with two fields: `name` and `value`.
