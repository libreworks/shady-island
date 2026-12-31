import type { IFileSystem } from "aws-cdk-lib/aws-efs";
import type { IBucket } from "aws-cdk-lib/aws-s3";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import type { IStringParameter } from "aws-cdk-lib/aws-ssm";
import type { FileSystemType } from "./filesystem";

/**
 * Options for the `ShellCommands.outputFile` method.
 */
export interface OutputFileOptions {
  /**
   * The bash heredoc delimiter
   *
   * @default - END_OF_FILE
   */
  readonly delimiter?: string;

  /**
   * Use `true` to enable variable and command substitution inside the heredoc.
   *
   * @default - disabled
   */
  readonly substitution?: boolean;
}

/**
 * Options for the `ShellCommands.addDirectory` method.
 */
export interface AddDirectoryOptions {
  /**
   * The username or numeric user ID to assign as the directory owner.
   */
  readonly owner?: string;

  /**
   * The group name or numeric group ID to assign as the directory group.
   */
  readonly group?: string;

  /**
   * The file mode, e.g. 2755, 0400
   */
  readonly mode?: string;
}

/**
 * Constructor properties for AptPackagesAddOn.
 */
export interface InstallAptPackagesOptions {
  /**
   * Additional Apt Repositories to enable using add-apt-repository.
   *
   * Each entry is double-quoted, so it can contain shell expansions, such as
   * `$(lsb_release -cs)`.
   */
  readonly repositories?: string[];
  /**
   * Whether to run apt autoremove after installation finishes.
   *
   * @default - true
   */
  readonly autoRemove?: boolean;
}

/**
 * A utility class that provides POSIX shell commands for User Data scripts.
 */
export class ShellCommands {
  /**
   * Checks whether text is unsafe to place inside a double-quoted shell string.
   *
   * Inside double quotes, `"` ends the string, `$` and `` ` `` start
   * expansions, `\` escapes the next character, and a newline ends the
   * command. Text without these characters is passed through literally.
   *
   * @param text - The text to check, such as a file path
   * @returns Whether `text` contains `"`, `$`, `` ` ``, `\`, or a newline
   */
  public static hasUnsafeCharacters(text: string): boolean {
    return /["$`\\\n]/.test(text);
  }

  /**
   * Quotes text so a POSIX shell passes it as exactly one argument.
   *
   * The text is wrapped in single quotes, inside which the shell interprets
   * nothing: no expansions, escapes, or word splitting. Each `'` in the text
   * is written as `'\''`, which ends the quoted string, adds an escaped quote,
   * and starts a new quoted string.
   *
   * @param text - The text to quote, such as a file path or an argument
   * @returns The quoted text, such as `'it'\''s'` for `it's`
   */
  public static quote(text: string): string {
    return `'${text.replace(/'/g, "'\\''")}'`;
  }

  /**
   * Wraps commands in a POSIX subshell.
   *
   * The result is an opening `(`, each command indented by two spaces, and a
   * closing `)`. Variables set and `exit` called inside the subshell don't
   * affect the rest of the script. With no commands, the result is empty,
   * because `( )` is a syntax error; the suffix is dropped too.
   *
   * Don't pass commands that contain a heredoc, such as those from
   * `outputFile`. The indentation would be added to the file's contents, and
   * the indented delimiter would never end the heredoc.
   *
   * @param commands - The commands to run in the subshell
   * @param suffix - Shell code appended after the closing `)`, separated by a
   *   space, such as `|| echo "failed" >&2` to act on the subshell's exit
   *   status
   * @returns The shell commands, or none if `commands` is empty
   */
  public static subshell(commands: string[], suffix?: string): string[] {
    if (commands.length === 0) {
      return [];
    }
    const end = suffix ? `) ${suffix}` : ")";
    return ["(", ...commands.map((c) => `  ${c}`), end];
  }

  /**
   * Writes the literal contents of a string to a destination file.
   *
   * @param contents - The file contents
   * @param destination - The filename to output
   * @param options - Configuration options
   * @returns The shell commands.
   */
  public static outputFile(
    contents: string,
    destination: string,
    options?: OutputFileOptions
  ) {
    const { delimiter = "END_OF_FILE", substitution } = options || {};
    const firstDelimiter = substitution ? delimiter : `'${delimiter}'`;
    return [
      `cat << ${firstDelimiter} > "${destination}"`,
      ...contents.split("\n"),
      delimiter,
    ];
  }

  /**
   * Gets commands to synchronize objects from an S3 bucket to the filesystem.
   *
   * e.g. `syncFromBucket(bucket, {"nginx-config": "/etc/nginx"})`.
   *
   * Be sure to grant your autoscaling group or EC2 instance read access.
   *
   * @param bucket - The source bucket
   * @param destinations - Record with S3 object keys to filesystem path values
   * @returns The shell commands.
   */
  public static syncFromBucket(
    bucket: IBucket,
    destinations: Record<string, string>
  ): string[] {
    const destinationsLength = Object.values(destinations).length;
    if (destinationsLength === 0) {
      return [];
    }

    const region = bucket.env.region;
    if (destinationsLength === 1) {
      return Object.entries(destinations).map(
        ([key, dest]) =>
          `aws --region ${region} s3 sync --only-show-errors "s3://${bucket.bucketName}/${key}" "${dest}"`
      );
    } else {
      const commands: string[] = [`configBucket="s3://${bucket.bucketName}"`];
      Object.entries(destinations).forEach(([key, dest]) =>
        commands.push(
          `aws --region ${region} s3 sync --only-show-errors "$configBucket/${key}" "${dest}"`
        )
      );
      return commands;
    }
  }

  /**
   * Uses either `mkdir` or `install` to create a directory.
   *
   * @param name - The name of the directory to create
   * @param options - Configuration options
   * @returns The shell commands.
   */
  public static addDirectory(
    name: string,
    options?: AddDirectoryOptions
  ): string[] {
    const { owner, group, mode } = options || {};
    if (!owner && !group) {
      return [mode ? `mkdir -p -m "${mode}" "${name}"` : `mkdir -p "${name}"`];
    }
    const parts = ["install -d"];
    if (mode) {
      parts.push(`-m "${mode}"`);
    }
    if (owner) {
      parts.push(`-o "${owner}"`);
    }
    if (group) {
      parts.push(`-g "${group}"`);
    }
    parts.push(`"${name}"`);
    return [parts.join(" ")];
  }

  /**
   * Gets the command to download a Secrets Manager secret to the filesystem.
   *
   * Be sure to grant your autoscaling group or EC2 instance read access.
   *
   * @param secret - The secret to download.
   * @param destination - The local filesystem path where the secret is stored.
   * @returns The shell commands.
   */
  public static downloadSecret(secret: ISecret, destination: string): string[] {
    const region = secret.env.region;

    return [
      `aws --region ${region} secretsmanager get-secret-value --secret-id "${secret.secretArn}" --query SecretString --output text > "${destination}"`,
    ];
  }

  /**
   * Gets the command to download an SSM Parameter Store parameter to a file.
   *
   * Works with `String` and `SecureString` parameters; `SecureString` values
   * are decrypted. The parameter is fetched by ARN, so parameters shared from
   * another account work too. Be sure to grant your autoscaling group or EC2
   * instance read access.
   *
   * @param parameter - The parameter to download
   * @param destination - The local filesystem path where the value is stored
   * @returns The shell commands
   */
  public static downloadParameter(
    parameter: IStringParameter,
    destination: string
  ): string[] {
    const region = parameter.env.region;

    return [
      `aws --region ${region} ssm get-parameter --name "${parameter.parameterArn}" --with-decryption --query Parameter.Value --output text > "${destination}"`,
    ];
  }

  /**
   * Gets a command to change the ownership and/or group membership of a file.
   *
   * If both `uid` and `gid` are provided, this method returns a single
   * `chown` command to set both values. If just `uid` is provided, this method
   * returns a single `chown` command that sets the owner. If just `gid` is
   * provided, this method returns a single `chgrp` command. If neither are
   * provided, this method returns an empty array.
   *
   * The owner and group are quoted, so each is passed literally. The filename
   * is double-quoted, so it can be a shell expression such as `$tmp`.
   *
   * @param filename - The local filesystem path to the file or directory.
   * @param uid - Optional. The owner username or uid.
   * @param gid - Optional. The group name or gid.
   * @returns The shell commands.
   */
  public static changeOwnership(
    filename: string,
    uid?: string,
    gid?: string
  ): string[] {
    const commands: string[] = [];

    if (uid && gid) {
      commands.push(`chown ${this.quote(`${uid}:${gid}`)} "${filename}"`);
    } else if (uid) {
      commands.push(`chown ${this.quote(uid)} "${filename}"`);
    } else if (gid) {
      commands.push(`chgrp ${this.quote(gid)} "${filename}"`);
    }

    return commands;
  }

  /**
   * Gets the command to mount an EFS filesystem to a destination path.
   *
   * Be sure to grant your autoscaling group or EC2 instance network access.
   *
   * @param filesystem - The EFS filesystem
   * @param destination - The local filesystem path for the mount point
   * @returns The shell commands.
   */
  public static mountElasticFileSystem(
    filesystem: IFileSystem,
    destination: string
  ): string[] {
    const region = filesystem.env.region;
    const filesystemHostname = `${filesystem.fileSystemId}.efs.${region}.amazonaws.com`;

    return [
      `mkdir -p "${destination}"`,
      `mount -t nfs4 -o nfsvers=4.1,rsize=1048576,wsize=1048576,hard,timeo=600,retrans=2,noresvport ${filesystemHostname}:/ "${destination}"`,
    ];
  }

  /**
   * Gets a command to disable unattended package upgrades on Debian/Ubuntu.
   *
   * @returns The shell commands.
   */
  public static disableUnattendedUpgrades(): string[] {
    return [
      'cp "/usr/share/unattended-upgrades/20auto-upgrades-disabled" "/etc/apt/apt.conf.d/"',
      "snap refresh --hold || true",
    ];
  }

  /**
   * Gets commands to setup APT and install packages.
   *
   * Repositories are added with `add-apt-repository -n`, which skips the
   * update it would otherwise run for each one; the single `update` that
   * follows refreshes the package lists. `-n` needs Ubuntu 18.04 or later.
   *
   * On first boot, `apt-daily.service` (which refreshes the package lists) and
   * `apt-daily-upgrade.service` (which runs `unattended-upgrade`) can hold
   * apt's locks while User Data runs. The `install` and `autoremove`
   * commands wait up to five minutes for the dpkg lock instead of failing at
   * once; the wait needs apt 1.9.11 or later (Ubuntu 20.04 and newer), and
   * older versions ignore the option. The `update` command takes a different
   * lock, on `/var/lib/apt/lists`, and apt can't wait for it, so `update` still
   * fails at once if another process is refreshing the package lists.
   *
   * @param packages - The packages to install
   * @param options - Configuration options
   * @returns The shell commands.
   */
  public static installAptPackages(
    packages: string[],
    options?: InstallAptPackagesOptions
  ): string[] {
    const { repositories = [], autoRemove = true } = options || {};
    const packagesToInstall = new Set(packages);
    const repositoriesToAdd = new Set(repositories);

    const lockTimeout = "-o DPkg::Lock::Timeout=300";
    const commands = [];

    if (repositoriesToAdd.size > 0) {
      commands.push(
        // Double quotes allow expansions, such as `$(lsb_release -cs)`.
        ...repositories.map((r) => `add-apt-repository -n -y "${r}"`)
      );
    }
    commands.push("apt -yq update");
    if (packagesToInstall.size > 0) {
      const packageNames = Array.from(packagesToInstall)
        .map((p) => this.quote(p))
        .join(" ");
      commands.push(
        `DEBIAN_FRONTEND=noninteractive apt -yq ${lockTimeout} -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" install ${packageNames}`
      );
    }
    if (autoRemove) {
      commands.push(`apt -yq ${lockTimeout} autoremove`);
    }

    return commands;
  }

  /**
   * Gets commands that mount a device by UUID and keep it mounted on reboot.
   *
   * The commands add an `fstab` entry for the device's UUID unless one
   * exists, reload systemd so it generates the mount unit, create the mount
   * point, and mount it.
   *
   * The commands use only POSIX shell syntax and leave the caller's shell
   * variables unchanged. If the device has no filesystem UUID, they log an
   * error and write no `fstab` entry, so the final `mount` fails. To check the result,
   * run `mountpoint -q` on the mount point afterward.
   *
   * @param device - The device path, or a shell expression such as `$device`
   * @param mountPoint - The absolute path to mount the device at, with no
   *   whitespace, which `fstab` would treat as a field separator
   * @param type - The filesystem type on the device
   * @param mountOptions - The mount options, joined with commas in `fstab`
   * @returns The shell commands.
   */
  public static mountVolume(
    device: string,
    mountPoint: string,
    type: FileSystemType,
    mountOptions: string[]
  ): string[] {
    const entry = `UUID=$uuid ${mountPoint} ${type.name} ${mountOptions.join(
      ","
    )} 0 2`;
    return [
      // A subshell keeps the uuid variable out of the caller's shell.
      ...ShellCommands.subshell([
        `uuid=$(blkid -s UUID -o value "${device}")`,
        'if [ -n "$uuid" ]; then',
        `  grep -q "^UUID=$uuid " /etc/fstab || echo "${entry}" >> /etc/fstab`,
        "else",
        `  echo "No filesystem UUID found on ${device}" >&2`,
        "fi",
      ]),
      // Regenerate mount units, so RequiresMountsFor= works before a reboot.
      "systemctl daemon-reload",
      ...ShellCommands.addDirectory(mountPoint),
      `mount "${mountPoint}"`,
    ];
  }
}
