import * as path from "node:path";
import { Duration, UnscopedValidationError } from "aws-cdk-lib";
import { Grant, IGrantable } from "aws-cdk-lib/aws-iam";
import type { ISecret } from "aws-cdk-lib/aws-secretsmanager";
import type { IStringParameter } from "aws-cdk-lib/aws-ssm";
import { ShellCommands } from "../commands";
import { IStarterAddOn, Starter } from "../starter";
import { Unit } from "../systemd";
import type { FileSystemOptions, SinglePriorityProps } from "./types";

/**
 * The directory that holds fetch scripts written by this library.
 */
const SCRIPT_DIRECTORY = "/usr/local/libexec/shady-island";

/**
 * The largest random delay added to each refresh timer run.
 */
const MAX_JITTER_SECONDS = 300;

/**
 * Constructor properties for `SecretFilesAddOn`.
 */
export interface SecretFilesAddOnProps extends SinglePriorityProps {
  /**
   * The name of the systemd unit that fetches the secrets, without `.service`.
   *
   * The name must be unique on the instance, so that several of these add-ons
   * can be registered with one `Starter`. It must also differ from your own
   * units' names, because this add-on writes
   * `/etc/systemd/system/<unitName>.service`, and `<unitName>-refresh.service`
   * and `<unitName>-refresh.timer` when `lifetime` is set.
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
    // Leave an unchanged file alone, so path units watching it don't fire. The
    // assignment is separate so that `set -e` stops the script if hashing fails.
    commands.push(
      'sum=$(sha256sum < "$tmp")',
      `if [ -f "${destination}" ] && [ "$(sha256sum < "${destination}")" = "$sum" ]; then rm -f -- "$tmp"; else mv -f -- "$tmp" "${destination}"; fi`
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
   * @throws UnscopedValidationError if `requiredBy` includes a unit that this
   *   add-on writes, such as `<unitName>.service`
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
      if (this.unitFileNames.includes(unit)) {
        throw new UnscopedValidationError(
          `Unit in requiredBy would be overwritten by this add-on: ${unit}`
        );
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
   * The file names of the systemd units this add-on writes.
   */
  private get unitFileNames(): string[] {
    const names = [`${this.unitName}.service`];
    if (this.lifetime) {
      names.push(
        `${this.unitName}-refresh.service`,
        `${this.unitName}-refresh.timer`
      );
    }
    return names;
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
   * enable and restart the unit, then enable and start the refresh timer if
   * there is one.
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
      `systemctl enable ${this.unitName}.service`,
      // An AMI made from an instance with this add-on has already started the
      // old unit, which stays active, so starting it again would do nothing.
      // This also restarts any running `requiredBy` units, because `enable`
      // made them require this unit.
      `systemctl restart ${this.unitName}.service`
    );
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
   * moving it into place. If a step fails, the script removes the temporary
   * file as it exits.
   *
   * @param directories - Every directory to create, shallowest first
   * @returns The script contents
   */
  private renderFetchScript(directories: string[]): string {
    const lines = [
      "#!/bin/bash",
      "set -eu",
      "umask 0077",
      // If a step fails, don't leave a partial or decrypted secret behind.
      'tmp=""',
      `trap 'rm -f -- "$tmp"' EXIT`,
    ];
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
