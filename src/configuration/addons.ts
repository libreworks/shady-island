import * as path from "node:path";
import { Duration, Lazy, UnscopedValidationError } from "aws-cdk-lib";
import type { IVolume } from "aws-cdk-lib/aws-ec2";
import type { IFileSystem } from "aws-cdk-lib/aws-efs";
import { Grant, IGrantable, PolicyStatement } from "aws-cdk-lib/aws-iam";
import type { IHostedZone } from "aws-cdk-lib/aws-route53";
import type { IBucket } from "aws-cdk-lib/aws-s3";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import type { IStringParameter } from "aws-cdk-lib/aws-ssm";
import { ShellCommands } from "./commands";
import type { FormatOptions } from "./filesystem";
import type { IFirewallRules } from "./firewall";
import { IStarterAddOn, Starter } from "./starter";
import { Unit } from "./systemd";

/**
 * The directory that holds fetch scripts written by this library.
 */
const SCRIPT_DIRECTORY = "/usr/local/libexec/shady-island";

/**
 * The largest random delay added to each refresh timer run.
 */
const MAX_JITTER_SECONDS = 300;

/**
 * Properties for starter add-ons that add a single script.
 */
export interface SinglePriorityProps {
  /**
   * The priority for the script added by this add-on.
   */
  readonly priority?: number;
}

/**
 * An add-on that configures an on-instance firewall.
 */
export class InstanceFirewallAddOn implements IStarterAddOn {
  /**
   * An add-on that configures an on-instance firewall.
   *
   * @param rules - The instance firewall rules
   * @param props - Optional configuration properties
   */
  public constructor(
    private readonly rules: IFirewallRules,
    private readonly props?: SinglePriorityProps
  ) {}

  public configure(starter: Starter): void {
    starter.addScript(
      this.props?.priority ?? 0,
      Lazy.string({ produce: () => this.rules.buildCommands().join("\n") })
    );
  }
}

/**
 * An add-on that synchronizes files from S3 to directories on the instance.
 *
 * This add-on also grants read access to the bucket.
 */
export class BucketSyncAddOn implements IStarterAddOn {
  /**
   * An add-on that synchronizes files from S3 to directories on the instance.
   *
   * This add-on also grants read access to the bucket.
   *
   * @param bucket - The S3 bucket from which files can be downloaded
   * @param destinations - An object where keys are S3 object key prefixes and values are filesystem directories
   * @param props - Optional configuration properties
   */
  public constructor(
    private readonly bucket: IBucket,
    private readonly destinations: Record<string, string>,
    private readonly props?: SinglePriorityProps
  ) {}

  public configure(starter: Starter): void {
    this.bucket.grantRead(starter);

    starter.addScript(
      this.props?.priority ?? 10,
      ...ShellCommands.syncFromBucket(this.bucket, this.destinations)
    );
  }
}

/**
 * Common properties for filesystem options.
 */
export interface FileSystemOptions {
  /**
   * The intended Linux username or ID of the owner of the mounted directory.
   *
   * @default - No chown command is executed
   */
  readonly chown?: string;

  /**
   * The intended Linux group name or ID of the group of the mounted directory.
   *
   * @default - No chgrp command is executed
   */
  readonly chgrp?: string;

  /**
   * The intended file mode of the mounted directory.
   *
   * Write the mode's digits as a decimal number, e.g. `2775` for
   * `rwxrwsr-x`. The digits are passed to `chmod` as written, so don't use an
   * octal literal such as `0o2775`.
   *
   * @default - No chmod command is executed
   */
  readonly chmod?: number;
}

/**
 * Constructor properties for ElasticFileSystemAddOn.
 */
export interface ElasticFileSystemAddOnProps
  extends SinglePriorityProps,
    FileSystemOptions {}

/**
 * An add-on that configures a mount point for an EFS filesystem.
 *
 * This add-on will produce a startup script to:
 * - Create the mount directory
 * - Mount the NFS filesystem to the mount point
 * - Optionally change the mode or ownership of the mount point
 *
 * This visitor also configures the Security Groups on both ends.
 */
export class ElasticFileSystemAddOn implements IStarterAddOn {
  /**
   * An add-on that configures a mount point for an EFS filesystem.
   *
   * This add-on will produce a startup script to:
   * - Create the mount directory
   * - Mount the NFS filesystem to the mount point
   * - Optionally change the mode or ownership of the mount point
   *
   * This add-on also configures the Security Groups on both ends.
   *
   * @param filesystem - The elastic filesystem to mount
   * @param destination - The directory to use as the mount point
   * @param props - Optional configuration properties
   */
  public constructor(
    private readonly filesystem: IFileSystem,
    private readonly destination: string,
    private readonly props?: ElasticFileSystemAddOnProps
  ) {}

  public configure(starter: Starter): void {
    const description = "Allow NFS traffic from EC2 to EFS";

    // The CDK source code definitely sets the default port to 2049.
    const port = this.filesystem.connections.defaultPort!;

    // To prevent circular references in case the stacks are different.
    for (const fsg of this.filesystem.connections.securityGroups) {
      for (const isg of starter.connections.securityGroups) {
        fsg.addIngressRule(isg, port, description, true);
        isg.addEgressRule(fsg, port, description);
      }
    }

    const postMount: string[] = [];
    const { chown, chgrp, chmod, priority = 10 } = this.props || {};
    if (chmod !== undefined) {
      postMount.push(`chmod ${chmod} "${this.destination}"`);
    }
    if (chown || chgrp) {
      postMount.push(
        ...ShellCommands.changeOwnership(this.destination, chown, chgrp)
      );
    }

    starter.addScript(
      priority,
      ...ShellCommands.mountElasticFileSystem(
        this.filesystem,
        this.destination
      ),
      ...postMount
    );
  }
}

/**
 * Constructor properties for UpdateRoute53AddOn.
 */
export interface UpdateRoute53AddOnProps extends SinglePriorityProps {
  /**
   * Whether to create/update an "A" record for the instance.
   *
   * @default - true
   */
  readonly ipv4?: boolean;

  /**
   * Whether to create/update an "AAAA" record for the instance.
   *
   * @default - false
   */
  readonly ipv6?: boolean;
}

/**
 * An add-on that updates Route 53 with instance public-facing IP addresses.
 *
 * This add-on also configures the necessary IAM policy.
 */
export class UpdateRoute53AddOn implements IStarterAddOn {
  /**
   * An add-on that updates Route 53 with instance public-facing IP addresses.
   *
   * This add-on also configures the necessary IAM policy.
   *
   * @param zone - The Route 53 hosted zone
   * @param subdomain - The subdomain of the DNS record
   * @param props - Optional configuration properties
   */
  public constructor(
    private readonly zone: IHostedZone,
    private readonly subdomain: string,
    private readonly props?: UpdateRoute53AddOnProps
  ) {}

  public configure(starter: Starter): void {
    const { ipv4 = true, ipv6 = false, priority = 5 } = this.props || {};

    if (!ipv4 && !ipv6) {
      return;
    }

    const recordTypes = [];
    if (ipv4) {
      recordTypes.push("A");
    }
    if (ipv6) {
      recordTypes.push("AAAA");
    }

    const fqdn = `${this.subdomain}.${this.zone.zoneName}`;
    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["route53:changeResourceRecordSets"],
        resources: [this.zone.hostedZoneArn],
        conditions: {
          "ForAllValues:StringLike": {
            "route53:ChangeResourceRecordSetsNormalizedRecordNames": [fqdn],
          },
          "ForAllValues:StringEquals": {
            "route53:ChangeResourceRecordSetsActions": ["UPSERT"],
            "route53:ChangeResourceRecordSetsRecordTypes": recordTypes,
          },
        },
      })
    );

    const commands = [
      'metaToken=$(curl -sX PUT "http://instance-data/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")',
      'metaTokenHeader="X-aws-ec2-metadata-token: $metaToken"',
      "IMD=http://instance-data/latest/meta-data",
      'IMDNIM="$IMD/network/interfaces/macs"',
      'myNetworkMac=$(curl -sH "$metaTokenHeader" "$IMDNIM/")',
      'IMDNIMC="$IMDNIM/$myNetworkMac"',
    ];

    const changeBatchChanges = [];
    if (ipv4) {
      commands.push(
        'myHostIpPublic=$(curl -sH "$metaTokenHeader" "${IMDNIMC}public-ipv4s")'
      );
      changeBatchChanges.push({
        Action: "UPSERT",
        ResourceRecordSet: {
          Name: fqdn,
          Type: "A",
          TTL: 300,
          ResourceRecords: [{ Value: "'$myHostIpPublic'" }],
        },
      });
    }
    if (ipv6) {
      commands.push(
        'myHostIpv6=$(curl -sH "$metaTokenHeader" "${IMDNIMC}ipv6s")'
      );
      changeBatchChanges.push({
        Action: "UPSERT",
        ResourceRecordSet: {
          Name: fqdn,
          Type: "AAAA",
          TTL: 300,
          ResourceRecords: [{ Value: "'$myHostIpv6'" }],
        },
      });
    }
    const changeBatch = { Changes: changeBatchChanges };

    starter.addScript(
      priority,
      ...commands,
      `aws route53 change-resource-record-sets --hosted-zone-id ${
        this.zone.hostedZoneId
      } --change-batch '${JSON.stringify(changeBatch)}'`
    );
  }
}

/**
 * Constructor properties for `SecretFilesAddOn`.
 */
export interface SecretFilesAddOnProps extends SinglePriorityProps {
  /**
   * The name of the systemd unit that fetches the secrets, without `.service`.
   *
   * The name must be unique on the instance, so that several of these add-ons
   * can be registered with one `Starter`.
   *
   * The filenames of the fetch scripts written to
   * `/usr/local/libexec/shady-island` include the unit name.
   *
   * @default - "secrets"
   */
  readonly unitName?: string;

  /**
   * The absolute path of the directory that contains the secret files.
   *
   * It's a good idea to use `tmpfs` for this directory to ensure secrets are
   * never written to persistent storage.
   *
   * @default - "/run/secrets"
   */
  readonly directory?: string;

  /**
   * The systemd units that depend on the fetched secrets, e.g. `nginx.service`.
   *
   * The fetch unit gets `Before=` and `RequiredBy=` for each of these units,
   * so it runs before them on every boot. On first boot, any of these units
   * that are already running are restarted after the secrets are fetched.
   *
   * @default - No units
   */
  readonly requiredBy?: string[];

  /**
   * How often to fetch the secrets again after boot.
   *
   * When set, a systemd timer re-runs the fetch every `lifetime`, with up to
   * 10% random delay capped at five minutes. A failed refresh leaves the
   * previous files in place. The refresh doesn't reload or restart any
   * service; to reload a service whose file changed, install a systemd
   * `.path` unit with `PathChanged=` set to the file, and a oneshot service
   * of the same name that runs `systemctl try-reload-or-restart`.
   *
   * @default - No timer; secrets are fetched once per boot
   */
  readonly lifetime?: Duration;
}

/**
 * A secret file that can be saved to an EC2 instance.
 *
 * Create one with a static method for its source: `secretsManager` or
 * `parameterStore`.
 */
export class SecretFile {
  /**
   * Download a file from AWS Secrets Manager.
   *
   * Only secrets stored as a `SecretString` are supported. The `chown`,
   * `chgrp`, and `chmod` options default to `root`, `root`, and `400`.
   *
   * @param secret - The secret to download
   * @param options - Optional filesystem options
   * @returns The file definition
   */
  public static secretsManager(
    secret: ISecret,
    options?: FileSystemOptions
  ): SecretFile {
    return new SecretFile(
      (grantee) => secret.grantRead(grantee),
      (destination) => ShellCommands.downloadSecret(secret, destination),
      options ?? {}
    );
  }

  /**
   * Download a file from AWS Systems Manager Parameter Store.
   *
   * Works with `String` and `SecureString` parameters; `SecureString` values
   * are decrypted. The `chown`, `chgrp`, and `chmod` options default to
   * `root`, `root`, and `400`.
   *
   * If a `SecureString` parameter uses a customer managed KMS key, import it
   * with `StringParameter.fromSecureStringParameterAttributes` and pass the
   * `encryptionKey`, so that the instance is granted decrypt access too.
   *
   * @param parameter - The parameter to download
   * @param options - Optional filesystem options
   * @returns The file definition
   */
  public static parameterStore(
    parameter: IStringParameter,
    options?: FileSystemOptions
  ): SecretFile {
    return new SecretFile(
      (grantee) => parameter.grantRead(grantee),
      (destination) => ShellCommands.downloadParameter(parameter, destination),
      options ?? {}
    );
  }

  private constructor(
    private readonly grant: (grantee: IGrantable) => Grant,
    private readonly download: (destination: string) => string[],
    private readonly options: FileSystemOptions
  ) {}

  /**
   * Grants read access to the source of the file.
   *
   * @param grantee - The principal to grant access to
   * @returns The resulting grant
   */
  public grantRead(grantee: IGrantable): Grant {
    return this.grant(grantee);
  }

  /**
   * Gets the shell commands to retrieve the secret and output the file.
   *
   * @returns An array of shell commands
   */
  public render(destination: string): string[] {
    const { dir, base } = path.posix.parse(destination);
    const temporary = path.posix.join(dir, `.${base}.XXXXXX`);
    const commands = [
      `tmp=$(mktemp "${temporary}")`,
      ...this.download("$tmp"),
      // Remove the newline added by --output text, as Kubernetes does.
      'truncate -s -1 "$tmp"',
    ];
    if (this.options.chown || this.options.chgrp) {
      commands.push(
        ...ShellCommands.changeOwnership(
          "$tmp",
          this.options.chown,
          this.options.chgrp
        )
      );
    }
    commands.push(`chmod ${this.options.chmod ?? 400} "$tmp"`);
    // Leave an unchanged file alone, so path units watching it don't fire.
    commands.push(
      `if cmp -s -- "$tmp" "${destination}"; then rm -f -- "$tmp"; else mv -f -- "$tmp" "${destination}"; fi`
    );
    return commands;
  }
}

/**
 * An add-on that writes secrets to files on the instance.
 *
 * Each file comes from AWS Secrets Manager or SSM Parameter Store; see
 * `SecretFile`.
 *
 * Files under `/run` are lost on reboot because it is a tmpfs, and User Data
 * runs only on first boot. This add-on instead installs a fetch script and a
 * systemd oneshot unit that runs it on every boot, then starts the unit
 * immediately, so that User Data scripts with a higher priority can read the
 * files.
 *
 * Each secret is written atomically with its own owner, group, and mode. A
 * file is replaced only if its contents changed.
 *
 * Units listed in `requiredBy` start after the secrets are fetched, and fail
 * to start if the fetch fails. On first boot, any of them already running are
 * restarted. When `lifetime` is set, a systemd timer fetches the secrets again
 * periodically; a failed refresh leaves the previous files in place.
 *
 * This add-on also grants read access to each secret or parameter.
 */
export class SecretFilesAddOn implements IStarterAddOn {
  /**
   * An add-on that writes secrets to files on every boot.
   *
   * @param files - An object whose keys are file paths relative to
   *   `directory`, which may include subdirectories, and whose values describe
   *   each secret
   * @param props - Optional configuration properties
   * @throws UnscopedValidationError if `files` is empty, or if any key is
   *   absolute, has empty, `.`, or `..` segments, contains `"`, `$`, `` ` ``,
   *   `\`, or a newline, or is a parent directory of another key
   * @throws UnscopedValidationError if `directory` is not absolute, or
   *   contains `"`, `$`, `` ` ``, `\`, or a newline
   * @throws UnscopedValidationError if `lifetime` is a token, under one
   *   minute, or not a whole number of seconds
   * @throws UnscopedValidationError if `unitName` or any `requiredBy` entry
   *   is not a valid systemd unit name
   */
  public constructor(
    private readonly files: Record<string, SecretFile>,
    private readonly props?: SecretFilesAddOnProps
  ) {
    const keys = Object.keys(files);
    if (keys.length === 0) {
      throw new UnscopedValidationError("At least one secret file is required");
    }
    for (const key of keys) {
      if (key.startsWith("/")) {
        throw new UnscopedValidationError(
          `Secret file path must be relative: ${key}`
        );
      }
      if (key.split("/").some((s) => s === "" || s === "." || s === "..")) {
        throw new UnscopedValidationError(
          `Secret file path has an invalid segment: ${key}`
        );
      }
      if (ShellCommands.hasUnsafeCharacters(key)) {
        throw new UnscopedValidationError(
          `Secret file path has an unsafe character: ${key}`
        );
      }
      if (keys.some((other) => other.startsWith(`${key}/`))) {
        throw new UnscopedValidationError(
          `Secret file path is a parent of another: ${key}`
        );
      }
    }

    const { directory, lifetime, unitName, requiredBy = [] } = props ?? {};
    if (directory !== undefined) {
      if (!path.posix.isAbsolute(directory)) {
        throw new UnscopedValidationError(
          `Directory must be absolute: ${directory}`
        );
      }
      if (ShellCommands.hasUnsafeCharacters(directory)) {
        throw new UnscopedValidationError(
          `Directory has an unsafe character: ${directory}`
        );
      }
    }
    if (lifetime !== undefined) {
      if (lifetime.isUnresolved()) {
        throw new UnscopedValidationError("Lifetime cannot be a token");
      }
      if (lifetime.toSeconds() < 60) {
        throw new UnscopedValidationError(
          "Lifetime must be at least one minute"
        );
      }
    }
    if (unitName !== undefined && !/^[A-Za-z0-9:_.-]+$/.test(unitName)) {
      throw new UnscopedValidationError(
        `Invalid systemd unit name: ${unitName}`
      );
    }
    for (const unit of requiredBy) {
      if (!/^[A-Za-z0-9:_.@-]+\.[a-z]+$/.test(unit)) {
        throw new UnscopedValidationError(`Invalid systemd unit name: ${unit}`);
      }
    }
  }

  public configure(starter: Starter): void {
    for (const file of Object.values(this.files)) {
      file.grantRead(starter);
    }

    // List every directory the fetch script creates, shallowest first, without
    // duplicates. Each level is listed separately, because `mkdir -p -m`
    // applies the mode only to the last component. The ancestors of
    // `directory` are included so that a deep `directory` gets mode 0755 at
    // every level it creates; `mkdir -p` leaves existing directories unchanged.
    const directories = new Set<string>();
    const add = (target: string) => {
      const segments = target.split("/").filter((s) => s !== "");
      for (let i = 1; i <= segments.length; i++) {
        directories.add(`/${segments.slice(0, i).join("/")}`);
      }
    };
    add(this.directory);
    for (const key of Object.keys(this.files)) {
      add(path.posix.dirname(path.posix.join(this.directory, key)));
    }
    const fetchScript = this.renderFetchScript([...directories]);

    const unitFiles: Record<string, string> = {
      [`${this.unitName}.service`]: this.renderUnitFile(),
    };
    if (this.lifetime) {
      unitFiles[`${this.unitName}-refresh.service`] =
        this.renderRefreshUnitFile();
      unitFiles[`${this.unitName}-refresh.timer`] = this.renderTimerFile(
        this.lifetime
      );
    }
    starter.addScript(
      this.props?.priority ?? 3,
      ...this.renderInstallCommands(fetchScript, unitFiles)
    );
  }

  /**
   * The name of the systemd unit, without `.service`.
   */
  private get unitName(): string {
    return this.props?.unitName ?? "secrets";
  }

  /**
   * The absolute path of the directory that contains the secret files.
   */
  private get directory(): string {
    return this.props?.directory ?? "/run/secrets";
  }

  /**
   * The systemd units that require the secrets.
   */
  private get requiredBy(): string[] {
    return this.props?.requiredBy ?? [];
  }

  /**
   * How often the timer fetches the secrets again, if at all.
   */
  private get lifetime(): Duration | undefined {
    return this.props?.lifetime;
  }

  /**
   * The absolute path of the fetch script.
   */
  private get scriptPath(): string {
    return `${SCRIPT_DIRECTORY}/${this.unitName}-fetch`;
  }

  /**
   * Renders the User Data commands that install and start the fetch unit.
   *
   * The commands write the fetch script and the unit files, reload systemd,
   * enable and start the unit, restart any running `requiredBy` units, then
   * enable and start the refresh timer if there is one.
   *
   * @param fetchScript - The contents of the fetch script
   * @param unitFiles - The contents of each unit file, by unit file name
   * @returns The shell commands
   */
  private renderInstallCommands(
    fetchScript: string,
    unitFiles: Record<string, string>
  ): string[] {
    const commands = [
      ...ShellCommands.addDirectory(SCRIPT_DIRECTORY, { mode: "0755" }),
      ...ShellCommands.outputFile(fetchScript, this.scriptPath),
      `chmod 0700 "${this.scriptPath}"`,
    ];
    for (const [name, contents] of Object.entries(unitFiles)) {
      commands.push(
        ...ShellCommands.outputFile(contents, `/etc/systemd/system/${name}`)
      );
    }
    commands.push(
      "systemctl daemon-reload",
      `systemctl enable --now ${this.unitName}.service`
    );
    if (this.requiredBy.length > 0) {
      commands.push(`systemctl try-restart ${this.requiredBy.join(" ")}`);
    }
    if (this.lifetime) {
      commands.push(`systemctl enable --now ${this.unitName}-refresh.timer`);
    }
    return commands;
  }

  /**
   * Renders the fetch script that the units run.
   *
   * The script sets `umask 0077`, creates each directory, and writes each
   * secret to a temporary file before setting its ownership and mode and
   * moving it into place.
   *
   * @param directories - Every directory to create, shallowest first
   * @returns The script contents
   */
  private renderFetchScript(directories: string[]): string {
    const lines = ["#!/bin/bash", "set -eu", "umask 0077"];
    for (const directory of directories) {
      lines.push(...ShellCommands.addDirectory(directory, { mode: "0755" }));
    }
    for (const [key, file] of Object.entries(this.files)) {
      lines.push(...file.render(path.posix.join(this.directory, key)));
    }
    return lines.join("\n");
  }

  /**
   * Renders the systemd unit file that fetches the secrets at boot.
   *
   * The unit must never be ordered after `multi-user.target`,
   * `cloud-init.target`, or `cloud-final.service`: User Data starts it from
   * `cloud-final.service` and waits for it, which would deadlock.
   *
   * @returns The unit file contents
   */
  private renderUnitFile(): string {
    const dependents = this.requiredBy.join(" ");
    return new Unit()
      .addCategory("Unit", {
        Description: `Fetch secret files (${this.unitName})`,
        Wants: "network-online.target",
        After: "network-online.target",
        ...(dependents ? { Before: dependents } : {}),
      })
      .addCategory("Service", {
        Type: "oneshot",
        RemainAfterExit: "yes",
        ...this.serviceSettings,
      })
      .addCategory("Install", {
        WantedBy: "multi-user.target",
        ...(dependents ? { RequiredBy: dependents } : {}),
      })
      .render();
  }

  /**
   * Renders the systemd unit file that the timer starts.
   *
   * It has no `RemainAfterExit`, so each timer run starts it again, and no
   * `[Install]` section, so only the timer starts it.
   *
   * @returns The unit file contents
   */
  private renderRefreshUnitFile(): string {
    return new Unit()
      .addCategory("Unit", {
        Description: `Refresh secret files (${this.unitName})`,
        Wants: "network-online.target",
        After: `network-online.target ${this.unitName}.service`,
      })
      .addCategory("Service", { Type: "oneshot", ...this.serviceSettings })
      .render();
  }

  /**
   * Renders the systemd timer file that starts the refresh unit.
   *
   * @param lifetime - How often to fetch the secrets again
   * @returns The timer file contents
   */
  private renderTimerFile(lifetime: Duration): string {
    const seconds = lifetime.toSeconds();
    const jitter = Math.min(Math.floor(seconds / 10), MAX_JITTER_SECONDS);
    return new Unit()
      .addCategory("Unit", {
        Description: `Refresh secret files periodically (${this.unitName})`,
      })
      .addCategory("Timer", {
        OnActiveSec: `${seconds}s`,
        OnUnitActiveSec: `${seconds}s`,
        RandomizedDelaySec: `${jitter}s`,
      })
      .addCategory("Install", { WantedBy: "timers.target" })
      .render();
  }

  /**
   * The `[Service]` settings shared by the boot and refresh units.
   */
  private get serviceSettings(): Record<string, string> {
    return {
      ExecStart: this.scriptPath,
      TimeoutStartSec: "5min",
      Environment: [
        "AWS_RETRY_MODE=standard",
        "AWS_MAX_ATTEMPTS=8",
        "AWS_METADATA_SERVICE_NUM_ATTEMPTS=5",
        "AWS_METADATA_SERVICE_TIMEOUT=2",
      ].join(" "),
    };
  }
}

/**
 * Constructor properties for `ElasticBlockStoreAddOn`.
 */
export interface ElasticBlockStoreAddOnProps
  extends SinglePriorityProps,
    FileSystemOptions {
  /**
   * The filesystem to create if the volume is blank.
   *
   * A volume that already has a filesystem is never formatted.
   */
  readonly filesystem: FormatOptions;

  /**
   * The mount options, written to the fourth field of `fstab`.
   *
   * Without `nofail`, an instance whose volume is missing at boot waits 90
   * seconds, then enters emergency mode and becomes unreachable. With it,
   * boot continues and the mount point is an empty directory on the root
   * volume, so units that use the volume should declare
   * `RequiresMountsFor=` on the mount point.
   *
   * @default - ["defaults", "nofail"]
   */
  readonly mountOptions?: string[];

  /**
   * The device name passed to `attach-volume`.
   *
   * On Xen instances, the volume appears at this path. On Nitro instances,
   * the volume is found by its ID instead, and this name is only recorded by
   * EC2.
   *
   * @default - "/dev/xvdf"
   */
  readonly deviceName?: string;
}

/**
 * An add-on that attaches an EBS volume, formats it if blank, and mounts it.
 *
 * On first boot, the instance attaches the volume to itself, waiting for any
 * previous instance to release it. If the volume has no filesystem, it is
 * formatted, and then `chown`, `chgrp`, and `chmod` are applied to the mount
 * point. The volume is mounted by UUID with an `fstab` entry, so it stays
 * mounted after a reboot or a stop and start.
 *
 * This add-on is designed for an Auto Scaling group with a maximum capacity
 * of one, whose subnets are all in the volume's Availability Zone, and whose
 * update policy terminates the old instance before launching its
 * replacement. The `mkfs` program for the filesystem must be installed.
 *
 * This add-on also grants permission to attach the volume, including KMS
 * access when the volume has an `encryptionKey`. A volume imported with
 * `Volume.fromVolumeAttributes` must be given its `encryptionKey` if it uses
 * a customer managed key, or attaching it fails at boot.
 */
export class ElasticBlockStoreAddOn implements IStarterAddOn {
  /**
   * An add-on that attaches an EBS volume, formats it if blank, and mounts it.
   *
   * @param volume - The volume to attach
   * @param mountPoint - The absolute path to mount the volume at
   * @param props - Configuration properties
   * @throws UnscopedValidationError if `mountPoint` is not absolute, or
   *   contains whitespace, `"`, `$`, `` ` ``, or `\`
   * @throws UnscopedValidationError if `deviceName` doesn't match
   *   `^/dev/(sd|xvd)[f-p]$`
   * @throws UnscopedValidationError if `mountOptions` is empty, or any entry
   *   contains whitespace or a comma
   */
  public constructor(
    private readonly volume: IVolume,
    private readonly mountPoint: string,
    private readonly props: ElasticBlockStoreAddOnProps
  ) {
    if (!path.posix.isAbsolute(mountPoint)) {
      throw new UnscopedValidationError(
        `Mount point must be absolute: ${mountPoint}`
      );
    }
    if (
      /\s/.test(mountPoint) ||
      ShellCommands.hasUnsafeCharacters(mountPoint)
    ) {
      throw new UnscopedValidationError(
        `Mount point has an unsafe character: ${mountPoint}`
      );
    }
    const { deviceName, mountOptions } = props;
    if (
      deviceName !== undefined &&
      !/^\/dev\/(sd|xvd)[f-p]$/.test(deviceName)
    ) {
      throw new UnscopedValidationError(`Invalid device name: ${deviceName}`);
    }
    if (mountOptions !== undefined) {
      if (mountOptions.length === 0) {
        throw new UnscopedValidationError("Mount options cannot be empty");
      }
      for (const option of mountOptions) {
        if (option === "" || /[\s,]/.test(option)) {
          throw new UnscopedValidationError(`Invalid mount option: ${option}`);
        }
      }
    }
  }

  public configure(starter: Starter): void {
    this.volume.grantAttachVolume(starter);
    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["ec2:DescribeVolumes"],
        resources: ["*"],
      })
    );

    const aws = `aws --region ${this.volume.env.region} ec2`;
    const { type, mkfsOptions = [] } = this.props.filesystem;
    const { deviceName = "/dev/xvdf", mountOptions = ["defaults", "nofail"] } =
      this.props;
    // Single quotes pass each option to mkfs as one argument, exactly as
    // written; a single quote inside an option is escaped as '\''.
    const quoted = mkfsOptions.map((o) => `'${o.replace(/'/g, "'\\''")}'`);
    const mkfs = ["mkfs", "-t", type.name, ...quoted, '"$device"'];
    const steps = [
      `volumeId="${this.volume.volumeId}"`,

      // Get this instance's ID from IMDSv2.
      'metaToken=$(curl -sX PUT "http://instance-data/latest/api/token" -H "X-aws-ec2-metadata-token-ttl-seconds: 300")',
      'metaTokenHeader="X-aws-ec2-metadata-token: $metaToken"',
      "IMD=http://instance-data/latest/meta-data",
      'instanceId=$(curl -sH "$metaTokenHeader" "$IMD/instance-id")',

      // Wait for any previous instance to release the volume, then attach it.
      `${aws} wait volume-available --volume-ids "$volumeId" || exit 1`,
      `${aws} attach-volume --volume-id "$volumeId" --instance-id "$instanceId" --device "${deviceName}" || exit 1`,
      `${aws} wait volume-in-use --volume-ids "$volumeId" --filters "Name=attachment.instance-id,Values=$instanceId" "Name=attachment.status,Values=attached" || exit 1`,

      // Find the device: an NVMe link on Nitro, or the device name on Xen.
      // EC2 can report the volume attached before udev creates the node.
      'device=""',
      "attempt=0",
      'while [ -z "$device" ] && [ "$attempt" -lt 60 ]; do',
      "  attempt=$((attempt + 1))",
      "  udevadm settle",
      `  for candidate in "/dev/disk/by-id/nvme-Amazon_Elastic_Block_Store_vol\${volumeId#vol-}" "${deviceName}"; do`,
      '    if [ -b "$candidate" ]; then device="$candidate"; break; fi',
      "  done",
      '  [ -n "$device" ] || sleep 1',
      "done",
      'if [ -z "$device" ]; then echo "No device found for volume $volumeId" >&2; exit 1; fi',

      // Format the volume only if blkid finds no filesystem (exit code 2).
      // Any other failure stops here, so a read error never formats data.
      "formatted=0",
      "blkidStatus=0",
      'blkid -p "$device" > /dev/null || blkidStatus=$?',
      'if [ "$blkidStatus" -eq 2 ]; then',
      `  ${mkfs.join(" ")} || exit 1`,
      "  formatted=1",
      'elif [ "$blkidStatus" -ne 0 ]; then',
      '  echo "Unable to probe $device for a filesystem" >&2',
      "  exit 1",
      "fi",

      ...ShellCommands.mountVolume(
        "$device",
        this.mountPoint,
        type,
        mountOptions
      ),
      // Stop unless the volume is mounted, whichever mount step failed.
      `mountpoint -q "${this.mountPoint}" || exit 1`,
      ...this.renderOwnershipCommands(),
    ];

    // Run the steps in a POSIX subshell, so that a failure skips only this
    // add-on's steps and its variables don't leak into later scripts.
    starter.addScript(
      this.props.priority ?? 10,
      ...ShellCommands.subshell(
        steps,
        `|| echo "Unable to attach and mount volume ${this.volume.volumeId} at ${this.mountPoint}" >&2`
      )
    );
  }

  /**
   * Renders the commands that set the mode and ownership of the mount point.
   *
   * The commands run only if the volume was just formatted, so changes made
   * later on the volume survive replacement instances. They run after
   * mounting; before that, they would change the directory under the mount.
   *
   * @returns The shell commands, or none if no mode or ownership is set
   */
  private renderOwnershipCommands(): string[] {
    const { chown, chgrp, chmod } = this.props;
    const commands: string[] = [];
    if (chmod !== undefined) {
      commands.push(`chmod ${chmod} "${this.mountPoint}"`);
    }
    if (chown || chgrp) {
      commands.push(
        ...ShellCommands.changeOwnership(this.mountPoint, chown, chgrp)
      );
    }
    if (commands.length === 0) {
      return [];
    }
    return [
      'if [ "$formatted" -eq 1 ]; then',
      ...commands.map((command) => `  ${command} || exit 1`),
      "fi",
    ];
  }
}
