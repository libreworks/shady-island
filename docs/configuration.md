# Configuration

These classes help configure EC2 instances when they launch.

- `Starter` – A class that orchestrates the startup process of EC2 instances using add-ons and prioritized scripts
- Add-ons for the `Starter`
  - `BucketSyncAddOn` – Downloads files from an S3 bucket to directories on the instance
  - `CertbotAddOn` – Gets and renews Let's Encrypt certificates with Certbot
  - `ElasticBlockStoreAddOn` – Attaches an EBS volume, formats it if it's blank, and mounts it
  - `ElasticFileSystemAddOn` – Mounts an EFS file system on the instance
  - `InstanceFirewallAddOn` – Configures an on-instance firewall
  - `SecretFilesAddOn` – Writes secrets from Secrets Manager or Parameter Store to files on the instance
  - `UpdateRoute53AddOn` – Creates or updates DNS records with the instance's public IP addresses
- `FileSystemType` – A filesystem type for the `ElasticBlockStoreAddOn`, like XFS or ext4
- `InstanceFirewall` – A class that produces the commands to configure an on-instance firewall (e.g. `iptables`)
- `ShellCommands` – A utility class that provides POSIX shell commands for User Data scripts
- `Unit` – A builder for the contents of systemd unit files

## Starter

The `Starter` class orchestrates the startup process of EC2 instances. It's a registry for add-ons. Each add-on can add permissions to the instance role, network rules to the security group, or scripts to the user data.

Every script has a numeric priority, and lower numbers run earlier. Add-ons can be registered in any order, but their scripts appear in the user data in order of priority.

The `Starter` class has three static methods: `forAutoScalingGroup`, `forLaunchTemplate`, and `forInstance`. The launch template _must_ have user data defined, or `forLaunchTemplate` throws an error.

```typescript
import { LaunchTemplate, UserData } from "aws-cdk-lib/aws-ec2";
import { Starter } from "shady-island/lib/configuration";

declare const launchTemplate: LaunchTemplate;

const starter = Starter.forLaunchTemplate(launchTemplate);
starter.addScript(100, "systemctl start nginx");
starter.addScript(-10, "apt -yq update", "apt -yq install nginx");
starter.withAddOns(addOn1, addOn2);
```

In this example, the `apt` commands run before `systemctl start nginx`, even though they were added later.

A `Starter` is both `IConnectable` and `IGrantable`, so you can use it to grant permissions and allow network traffic just as you would the underlying construct.

### Add-ons

An add-on is any object that implements `IStarterAddOn`. It has a single method, `configure`, which receives the `Starter`. You can write your own.

```typescript
import { IStarterAddOn, Starter } from "shady-island/lib/configuration";

class HelloWorldAddOn implements IStarterAddOn {
  public configure(starter: Starter): void {
    starter.addScript(50, 'echo "Hello, World!" > /tmp/hello.txt');
  }
}
```

This library includes seven add-ons.

#### `BucketSyncAddOn`

The `BucketSyncAddOn` downloads files from an S3 bucket to directories on the instance using `aws s3 sync`. The keys of the `destinations` object are S3 object key prefixes, and the values are directories on the instance. This add-on also grants the instance read access to the bucket.

```typescript
import { Bucket } from "aws-cdk-lib/aws-s3";
import { BucketSyncAddOn } from "shady-island/lib/configuration";

declare const bucket: Bucket;

starter.withAddOns(
  new BucketSyncAddOn(bucket, {
    "nginx-config": "/etc/nginx",
    "php-config": "/etc/php",
  })
);
```

The instance needs the AWS CLI installed for this to work.

#### `CertbotAddOn`

The `CertbotAddOn` gets Let's Encrypt certificates with Certbot on first boot and sets up deploy hooks for renewals. Each certificate has its own domains and authenticator, and is named after its first domain, minus any leading `*.`, so its files are in `/etc/letsencrypt/live/<name>/`. Depending on the authenticators, this add-on also grants the instance Route 53 permissions or opens port 80 in its security group.

```typescript
import { IHostedZone } from "aws-cdk-lib/aws-route53";
import { IBucket } from "aws-cdk-lib/aws-s3";
import {
  CertbotAddOn,
  CertbotAuthenticator,
} from "shady-island/lib/configuration";

declare const zone: IHostedZone;
declare const bucket: IBucket;

starter.withAddOns(
  new CertbotAddOn({
    certificates: [
      {
        domains: ["example.com", "*.example.com"],
        authenticator: CertbotAuthenticator.route53(zone),
      },
      {
        domains: ["old-brand.org", "www.old-brand.org"],
        authenticator: CertbotAuthenticator.webroot("/var/www/acme"),
      },
    ],
    email: "admin@example.com",
    backup: { bucket },
    deployCommands: ["systemctl reload nginx"],
  })
);
```

Each certificate is issued and renewed on its own, so a failure for one doesn't hold up the others. That makes separate certificates a good fit for domains you don't control, such as a customer's redirect domains: if a customer lets a domain lapse, only its certificate fails to renew. A domain can't appear in more than one certificate.

A `Starter` supports only one `CertbotAddOn`. Every certificate shares Certbot's account, backup, and deploy hooks, so a second add-on would delete the first one's hooks and restore over its state. List every certificate in one add-on instead.

The `CertbotAuthenticator` class has three ways to prove you control the domains:

- `route53` creates `dns-01` TXT records in a hosted zone. Every domain must be in the zone. It supports wildcard domains, and the domains don't have to point at the instance. The instance gets permission to change only the `_acme-challenge` TXT records for the certificate's domains. It needs the `certbot-dns-route53` plugin.
- `webroot` writes `http-01` challenge files to a directory that your web server serves. The domains must already point at the instance, and your web server must be running when the certificate is requested.
- `standalone` runs Certbot's own web server on port 80, so port 80 must be free during issuance and every renewal. By default, it opens port 80 to all IPv4 and IPv6 addresses. Set `openIngress` to `false` to manage the security group yourself.

`webroot` and `standalone` don't support wildcard domains. You can write your own authenticator by implementing `ICertbotAuthenticator`.

Each entry of `deployCommands` is written to its own deploy hook file in `/etc/letsencrypt/renewal-hooks/deploy`, and they run in order. Each file runs with `set -eu`, so a failing command doesn't stop the others. Put steps that depend on each other in one command, joined with `&&`. The commands are shared by every certificate. They run after a certificate is issued, after a certificate is restored from a backup, and after each renewal. On first boot, they run once for each certificate, so a service can reload several times in a row. Certbot sets `RENEWED_LINEAGE` to the certificate's directory and `RENEWED_DOMAINS` to its domains, separated by spaces. Use them to act on only some certificates, for example with `case "$RENEWED_LINEAGE" in */example.com) …;; esac`.

With `backup`, the `/etc/letsencrypt` directory is restored from S3 on first boot and uploaded after each new or renewed certificate, so a replacement instance reuses the account and certificates instead of requesting new ones. If you change a certificate's domains, or it's due for renewal, the next instance replaces it. If that fails, an error is logged and the restored certificate stays in use. Let's Encrypt has rate limits on duplicate certificates, so use a backup for instances that get replaced often. By default, the object key is `letsencrypt/backup.tar.gz`. The instance can only read and write that one object. The archive contains the private keys, so keep the bucket private and encrypted.

You can also start from a backup of an existing `/etc/letsencrypt` directory. Create it with `tar -czf backup.tar.gz -C /etc letsencrypt` and upload it to the backup's object key before you launch the instance. Certificates are matched by name, which is the first domain without any leading `*.`. An existing certificate with another name, such as `example.com-0001`, isn't reused, and a new one is requested.

Changing a certificate's `authenticator` doesn't affect a restored certificate that Certbot keeps: renewals continue to use the old method, and fail if it no longer works. To switch, deploy the change, then run these commands on the new instance with the new method's arguments. The first one tests the new method and saves it without issuing a certificate, and the second one uploads a new backup. `certbot reconfigure` requires Certbot 2.3 or later.

```shell
certbot reconfigure --cert-name example.com --webroot -w /var/www/html
/etc/letsencrypt/renewal-hooks/deploy/90-shady-island-backup
```

A certificate you remove from `certificates` stays in the backup and keeps renewing. To get rid of it, run `certbot delete --cert-name <name>` on the instance, then run `/etc/letsencrypt/renewal-hooks/deploy/90-shady-island-backup` to upload a new backup.

This add-on has two scripts. The setup script (priority `4` by default) restores the backup, writes the deploy hooks, and registers the ACME account. The issue script (priority `50` by default) requests each certificate, or runs the deploy commands for a restored one. The issue script runs late because `webroot` validation needs a running web server. Scripts with priorities between the two run before the certificates exist, so a web server that needs them must start after the issue script or cope with them being missing. When every certificate uses `route53`, you can lower `issuePriority`.

If any step fails, the rest of that script's steps are skipped and an error is logged, but the rest of the User Data still runs. Each certificate's steps are separate, so a certificate that fails to issue doesn't stop the next one. If the setup script fails, the issue script logs an error and doesn't request any certificates.

Certbot must be installed and its renewal timer enabled before the setup script runs; this add-on does neither. Install both in your custom AMI, or in a script with a lower priority than `setupPriority`. With `backup`, the instance needs the AWS CLI installed, too.

This add-on was designed for single instances, such as an auto-scaling group with a maximum capacity of one. If you must use it on more than one instance, give each a different backup bucket.

#### `ElasticBlockStoreAddOn`

The `ElasticBlockStoreAddOn` attaches an EBS volume to the instance on first boot, formats it if it's blank, and mounts it. This lets an instance keep its data on a volume that outlives the instance, so a replacement instance picks up right where the old one left off. This add-on also grants the instance permission to attach the volume.

```typescript
import { RemovalPolicy, Size } from "aws-cdk-lib";
import { UpdatePolicy } from "aws-cdk-lib/aws-autoscaling";
import {
  AmazonLinuxCpuType,
  InstanceType,
  IVpc,
  MachineImage,
  UserData,
  Volume,
} from "aws-cdk-lib/aws-ec2";
import { Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import {
  ElasticBlockStoreAddOn,
  FileSystemType,
  Starter,
} from "shady-island/lib/configuration";
import {
  NetworkInterface,
  SingletonLaunchTemplate,
} from "shady-island/lib/networking";

declare const vpc: IVpc;
declare const networkInterface: NetworkInterface;

const volume = new Volume(stack, "Volume", {
  availabilityZone: networkInterface.subnet.availabilityZone,
  size: Size.gibibytes(50),
  encrypted: true,
  removalPolicy: RemovalPolicy.RETAIN,
});
const launchTemplate = new SingletonLaunchTemplate(stack, "LaunchTemplate", {
  networkInterface,
  instanceType: new InstanceType("t4g.small"),
  machineImage: MachineImage.latestAmazonLinux2023({
    cpuType: AmazonLinuxCpuType.ARM_64,
  }),
  role: new Role(stack, "Role", {
    assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
  }),
  userData: UserData.forLinux(),
});
launchTemplate.createAutoScalingGroup("Group", {
  vpc,
  updatePolicy: UpdatePolicy.rollingUpdate({
    minInstancesInService: 0,
    maxBatchSize: 1,
  }),
});

Starter.forLaunchTemplate(launchTemplate).withAddOns(
  new ElasticBlockStoreAddOn(volume, "/srv/data", {
    filesystem: { type: FileSystemType.XFS, mkfsOptions: ["-L", "data"] },
    mountOptions: ["defaults", "nofail", "noatime"],
    chown: "ec2-user",
    chgrp: "ec2-user",
    chmod: 2775,
  })
);
```

The volume is only formatted if it's blank: no filesystem is found, and its first MiB is all zeros, as on a new EBS volume. If it has no filesystem but isn't blank, or can't be read, an error is logged and the volume isn't mounted. To reuse such a volume, format it yourself. `chown`, `chgrp`, and `chmod` are only applied right after formatting, so changes you make later are kept. Use a `FileSystemType` constant (`XFS`, `EXT4`, or `BTRFS`), or `FileSystemType.of` for any other type the instance supports. Each entry of `mkfsOptions` is passed to `mkfs` as one argument, so put a flag and its value in separate entries. The volume is mounted by UUID with an `/etc/fstab` entry, so it stays mounted after a reboot. By default, the device name is `/dev/xvdf` and the mount options are `defaults` and `nofail`.

To attach several volumes to one instance, use an add-on for each and give each a different `deviceName`, from `/dev/xvdf` to `/dev/xvdp`. Adding two with the same name to one `Starter` throws an error. Names such as `/dev/sdf` aren't supported, because on Xen instances the volume can appear as `/dev/xvdf` instead. Also avoid the names of any other volumes attached to the instance, which this add-on can't check.

An EBS volume can only be attached to one instance at a time, and only in its own Availability Zone. That means:

- The auto-scaling group needs a maximum capacity of one.
- Every subnet the instance can launch in must be in the volume's Availability Zone. A `SingletonLaunchTemplate` takes care of both.
- The update policy must terminate the old instance before launching a new one (e.g. `minInstancesInService: 0` for rolling updates, or a minimum healthy percentage of `0` for an instance refresh).

Give the volume a `RemovalPolicy` of `RETAIN`, so deleting the stack doesn't delete your data. If you import a volume with `Volume.fromVolumeAttributes` and it's encrypted with a customer managed KMS key, pass its `encryptionKey`, too. Otherwise, the instance won't get permission to use the key, and attaching the volume fails at boot.

If the volume is missing at boot, `nofail` lets the instance start anyway. Without it, the instance waits 90 seconds and then enters emergency mode, where you can only reach it through the serial console. With it, the mount point is just an empty directory on the root volume, so your services could write to the wrong disk. To prevent that, declare `RequiresMountsFor=/srv/data` in the unit files of services that use the volume.

On first boot, your services need to start _after_ this add-on's script, so install and start them in scripts with a higher priority than this add-on's (`10` by default), or disable them in your custom AMI. On Debian and Ubuntu, `apt install` starts services right away, so don't install them in a script with a lower priority. If your image starts a service on its own, restart it in a script with a higher priority.

If any step fails, the rest of this add-on's steps are skipped and an error is logged, but the rest of the User Data still runs.

The instance needs the AWS CLI and the `mkfs` program for the filesystem (e.g. `xfsprogs` for XFS) installed for this to work.

#### `ElasticFileSystemAddOn`

The `ElasticFileSystemAddOn` mounts an EFS file system on the instance. It creates the mount directory, mounts the file system, and optionally changes the mode or ownership of the mount point. This add-on also configures the security groups on both ends to allow NFS traffic.

```typescript
import { FileSystem } from "aws-cdk-lib/aws-efs";
import { ElasticFileSystemAddOn } from "shady-island/lib/configuration";

declare const fileSystem: FileSystem;

starter.withAddOns(
  new ElasticFileSystemAddOn(fileSystem, "/mnt/shared", {
    chown: "www-data",
    chgrp: "www-data",
    chmod: 2775,
  })
);
```

The instance needs an NFS client installed (e.g. the `nfs-common` package on Debian and Ubuntu).

#### `InstanceFirewallAddOn`

The `InstanceFirewallAddOn` adds the commands produced by an `IFirewallRules` (see `InstanceFirewall` below) to the user data. The commands are evaluated lazily, so you can keep adding rules after you register the add-on.

```typescript
import { Port } from "aws-cdk-lib/aws-ec2";
import {
  InstanceFirewall,
  InstanceFirewallAddOn,
} from "shady-island/lib/configuration";

const firewall = InstanceFirewall.iptables().inboundFromAnyIpv4(Port.HTTPS);
starter.withAddOns(new InstanceFirewallAddOn(firewall, { priority: -1000 }));
firewall.inboundFromAnyIpv4(Port.HTTP); // This rule is included, too
```

You'll probably want the firewall configured before anything else, so give it a low priority.

#### `SecretFilesAddOn`

The `SecretFilesAddOn` writes secrets to files on the instance, one file per secret. The keys of the `files` object are paths relative to the `directory`, and they can include subdirectories. Each value is a `SecretFile`, which comes from either Secrets Manager (`SecretFile.secretsManager`) or Parameter Store (`SecretFile.parameterStore`), and can set the owner, group, and mode of its file. This add-on also grants the instance read access to each secret or parameter.

```typescript
import { Duration } from "aws-cdk-lib";
import { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import { IStringParameter } from "aws-cdk-lib/aws-ssm";
import { SecretFile, SecretFilesAddOn } from "shady-island/lib/configuration";

declare const databaseSecret: ISecret;
declare const tlsKey: ISecret;
declare const apiToken: IStringParameter;

starter.withAddOns(
  new SecretFilesAddOn(
    {
      "database.json": SecretFile.secretsManager(databaseSecret, {
        chown: "app",
      }),
      "nginx/tls.key": SecretFile.secretsManager(tlsKey, {
        chown: "www-data",
        chmod: 440,
      }),
      "api-token": SecretFile.parameterStore(apiToken, { chown: "app" }),
    },
    {
      unitName: "app-secrets",
      requiredBy: ["app.service", "nginx.service"],
      lifetime: Duration.hours(1),
    }
  )
);
```

By default, the files go in `/run/secrets`, and each one is owned by root with mode `0400`. Write `chmod` as the digits of the mode, such as `440`, not as an octal literal like `0o440`. Secrets Manager secrets must be stored as a `SecretString`. Parameters can be a `String` or a `SecureString`; a `SecureString` is decrypted. Parameters shared from another account work, too. If it uses a customer managed KMS key, import it with `StringParameter.fromSecureStringParameterAttributes` and its `encryptionKey`, so the instance can decrypt it.

The `/run` directory is a tmpfs, so secrets never touch persistent storage, but they disappear on every reboot. User Data only runs on first boot, so this add-on installs a systemd unit (named by `unitName`, `secrets` by default, which must differ from the names of your own units) that downloads the secrets on every boot. User Data starts the unit right away, so scripts with a higher priority than this add-on's (`3` by default) can read the files. Each file is replaced atomically, so readers never see a partial file.

The units in `requiredBy` start after the secrets are downloaded, and they won't start if the download fails. You can also declare `Requires=` and `After=` on the secrets unit in your own unit files. On first boot, your services need to start _after_ this add-on's script, so install and start them in scripts with a higher priority, or disable them in your custom AMI. On Debian and Ubuntu, `apt install` starts services right away, so don't install them in a script with a lower priority. As a safeguard, this add-on restarts any unit in `requiredBy` that's already running.

If you set the `lifetime`, a systemd timer downloads the secrets again that often, with a small random delay. A file is only replaced if its contents changed, and a failed refresh leaves the previous files in place. The timer doesn't reload any services. If a service only reads its secrets at startup, you can reload it with a systemd path unit (see `Unit` below).

The instance needs the AWS CLI and systemd installed for this to work.

#### `UpdateRoute53AddOn`

The `UpdateRoute53AddOn` creates or updates DNS records in a Route 53 hosted zone with the instance's public-facing IP addresses. It's useful for instances that don't have a fixed IP address. By default, it upserts only an `A` record, but it can also upsert an `AAAA` record.

This add-on also adds an IAM policy to the instance role. The policy only permits the `UPSERT` action on the specific record name and record types.

```typescript
import { IHostedZone } from "aws-cdk-lib/aws-route53";
import { UpdateRoute53AddOn } from "shady-island/lib/configuration";

declare const hostedZone: IHostedZone;

// Creates or updates "server.example.com" if the zone is "example.com"
starter.withAddOns(
  new UpdateRoute53AddOn(hostedZone, "server", { ipv4: true, ipv6: true })
);
```

The instance needs the AWS CLI installed for this to work.

## InstanceFirewall

The `InstanceFirewall` class produces the commands needed to configure a firewall on the instance itself. A security group controls traffic to and from the network interface, but an on-instance firewall adds another layer of defense.

Right now, there's one static method: `iptables`. It returns an `IFirewallRules` object with a fluent interface for declaring inbound and outbound rules. Only TCP, UDP, ICMP, and ICMPv6 rules are allowed.

```typescript
import { Port } from "aws-cdk-lib/aws-ec2";
import { Address } from "shady-island/lib/networking";
import { InstanceFirewall } from "shady-island/lib/configuration";

const firewall = InstanceFirewall.iptables()
  .inboundFromAnyIpv4(Port.HTTPS)
  .inboundFromAnyIpv6(Port.HTTPS)
  .inbound(Port.SSH, Address.ipv4("10.0.0.0/16"))
  .outboundToAnyIpv4(Port.tcp(443))
  .outbound(Port.tcp(5432), Address.ipv4("10.0.0.0/16"));

const commands: string[] = firewall.buildCommands();
```

The `buildCommands` method returns `iptables` and `ip6tables` commands. Loopback traffic and established connections are always allowed, and everything else not explicitly declared is rejected. The rules are saved to `/etc/iptables/rules.v4` and `/etc/iptables/rules.v6`, so they persist across reboots if the `iptables-persistent` package is installed.

## Unit

The `Unit` class builds the contents of a systemd unit file. Each call to `addCategory` adds a section, like `[Service]`, with the given settings. The `render` method returns the file contents, with the sections in the order you added them.

An object can't repeat a key, so give settings with several values (e.g. `After` or `Environment`) a single space-separated value.

This example reloads nginx whenever the `SecretFilesAddOn` changes its TLS key.

```typescript
import { ShellCommands, Unit } from "shady-island/lib/configuration";

const pathUnit = new Unit()
  .addCategory("Unit", { Description: "Watch the nginx TLS key" })
  .addCategory("Path", { PathChanged: "/run/secrets/nginx/tls.key" })
  .addCategory("Install", { WantedBy: "multi-user.target" });
const serviceUnit = new Unit()
  .addCategory("Unit", { Description: "Reload nginx" })
  .addCategory("Service", {
    Type: "oneshot",
    ExecStart: "/usr/bin/systemctl try-reload-or-restart nginx.service",
  });

starter.addScript(
  20,
  ...ShellCommands.outputFile(
    pathUnit.render(),
    "/etc/systemd/system/nginx-tls.path"
  ),
  ...ShellCommands.outputFile(
    serviceUnit.render(),
    "/etc/systemd/system/nginx-tls.service"
  ),
  "systemctl daemon-reload",
  "systemctl enable --now nginx-tls.path"
);
```

When the key file changes, systemd starts `nginx-tls.service`, which reloads nginx if it's running.

## ShellCommands

The `ShellCommands` class has static methods that produce POSIX shell commands for User Data scripts. Each method returns an array of strings.

| Method                      | Description                                                                    |
| --------------------------- | ------------------------------------------------------------------------------ |
| `addDirectory`              | Creates a directory with `mkdir`, or with `install` if owner or group is given |
| `changeOwnership`           | Changes the owner and/or group of a file using `chown` or `chgrp`              |
| `disableUnattendedUpgrades` | Disables unattended package upgrades on Debian and Ubuntu                      |
| `downloadParameter`         | Downloads a Parameter Store parameter to a file                                |
| `downloadSecret`            | Downloads a Secrets Manager secret to a file                                   |
| `hasUnsafeCharacters`       | Checks whether text is unsafe inside a double-quoted shell string              |
| `installAptPackages`        | Adds APT repositories, then installs packages                                  |
| `mountElasticFileSystem`    | Mounts an EFS file system at a directory                                       |
| `mountVolume`               | Mounts a formatted device by UUID and adds it to `/etc/fstab`                  |
| `outputFile`                | Writes the contents of a string to a file using a heredoc                      |
| `quote`                     | Quotes text so the shell passes it as exactly one argument                     |
| `subshell`                  | Wraps commands in a subshell, indenting each one                               |
| `syncFromBucket`            | Downloads objects from an S3 bucket to directories using `aws s3 sync`         |

```typescript
import { Instance, UserData } from "aws-cdk-lib/aws-ec2";
import { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import { ShellCommands } from "shady-island/lib/configuration";

declare const secret: ISecret;
declare const instance: Instance;

const userData = UserData.forLinux();
userData.addCommands(
  ...ShellCommands.installAptPackages(["nginx", "redis-server"], {
    repositories: ["ppa:redislabs/redis"],
  }),
  ...ShellCommands.addDirectory("/run/secrets", {
    owner: "root",
    mode: "0700",
  }),
  ...ShellCommands.downloadSecret(secret, "/run/secrets/database.json"),
  ...ShellCommands.outputFile("Hello, World!", "/var/www/html/index.html")
);

// Be sure to grant the instance any permissions it needs
secret.grantRead(instance);
```

Methods that call AWS (`downloadParameter`, `downloadSecret`, and `syncFromBucket`) don't grant any permissions. Methods that connect to other resources (`mountElasticFileSystem`) don't allow any network traffic. The add-ons above take care of both, so prefer them when they fit.
