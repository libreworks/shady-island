import { posix } from "node:path";
import { Token, UnscopedValidationError } from "aws-cdk-lib";
import { Peer, Port } from "aws-cdk-lib/aws-ec2";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import type { IHostedZone } from "aws-cdk-lib/aws-route53";
import type { IBucket } from "aws-cdk-lib/aws-s3";
import { ShellCommands } from "../commands";
import type { IStarterAddOn, Starter } from "../starter";

/**
 * The directory Certbot runs deploy hooks from after each renewal.
 */
const HOOK_DIRECTORY = "/etc/letsencrypt/renewal-hooks/deploy";

/**
 * The S3 object key used when `CertbotBackupOptions.key` is omitted.
 */
const DEFAULT_BACKUP_KEY = "letsencrypt/backup.tar.gz";

/**
 * The prefix of the deploy hook files written for `deployCommands`.
 */
const RUN_HOOK_PREFIX = "10-shady-island-run-";

/**
 * The deploy hook file that uploads the backup.
 */
const BACKUP_HOOK = `${HOOK_DIRECTORY}/90-shady-island-backup`;

/**
 * The marker file the setup script writes when it succeeds.
 */
const MARKER = "/run/shady-island-certbot.ready";

/**
 * A certificate with its domains lowercased and its name derived.
 */
interface Certificate {
  /**
   * The certificate name: the first domain without any leading `*.`.
   */
  readonly name: string;

  /**
   * The certificate's domains, lowercased unless they're tokens.
   */
  readonly domains: string[];

  /**
   * How control of the domains is proven.
   */
  readonly authenticator: ICertbotAuthenticator;
}

/**
 * Lowercases a domain, unless it's a token, which lowercasing would corrupt.
 *
 * @param domain - The domain
 * @returns The lowercase domain, or the token unchanged
 */
function lowercase(domain: string): string {
  return Token.isUnresolved(domain) ? domain : domain.toLowerCase();
}

/**
 * Removes a leading `*.` from a domain.
 *
 * @param domain - The domain
 * @returns The domain without its wildcard label
 */
function stripWildcard(domain: string): string {
  return domain.replace(/^\*\./, "");
}

/**
 * Throws if any domain is a wildcard.
 *
 * @param domains - The domains to check
 * @param authenticator - The authenticator name, for the message
 * @throws UnscopedValidationError if any domain starts with `*.`
 */
function rejectWildcards(domains: string[], authenticator: string): void {
  const wildcard = domains.find((d) => d.startsWith("*."));
  if (wildcard) {
    throw new UnscopedValidationError(
      `The ${authenticator} authenticator doesn't support wildcard domains: ${wildcard}`
    );
  }
}

/**
 * What an authenticator contributes to the add-on's scripts.
 */
export interface CertbotAuthenticatorConfig {
  /**
   * Arguments appended to `certbot certonly`.
   *
   * Each entry is single-quoted and reaches Certbot as exactly one argument,
   * so a flag and its value go in separate entries.
   */
  readonly arguments: string[];

  /**
   * Commands for the setup script, run after the restore.
   *
   * They run under `umask 0022`, inside the setup script's subshell. A
   * failing command doesn't stop the script by itself; end it with
   * `|| exit 1` to skip the rest of the setup.
   *
   * @default - No commands
   */
  readonly setupCommands?: string[];
}

/**
 * Proves control of a certificate's domains to the ACME server.
 *
 * Certbot implements ACME challenges with authenticator plugins, such as
 * `webroot` for `http-01` and `dns-route53` for `dns-01`. Implement this
 * interface to use a plugin the built-in authenticators don't cover.
 */
export interface ICertbotAuthenticator {
  /**
   * Prepares the authenticator for an add-on's certificate.
   *
   * Called once per certificate from the add-on's `configure`. Adds any IAM grants or
   * security group rules to the starter, and validates the domains.
   *
   * @param starter - The starter being configured
   * @param domains - The certificate's domains, in order
   * @returns The arguments and setup commands for the add-on's scripts
   * @throws UnscopedValidationError if any domain is unsupported
   */
  bind(starter: Starter, domains: string[]): CertbotAuthenticatorConfig;
}

/**
 * Configuration properties for `CertbotAuthenticator.standalone`.
 */
export interface StandaloneAuthenticatorProps {
  /**
   * Whether to allow inbound TCP 80 from any IPv4 or IPv6 address.
   *
   * Let's Encrypt validates from several unpublished locations, and renewals
   * happen at random times, so the port can't be narrowed or opened only
   * during issuance. Set this to `false` to manage the security group
   * yourself. Host firewall rules, such as `InstanceFirewallAddOn`, are never
   * changed.
   *
   * @default true
   */
  readonly openIngress?: boolean;
}

/**
 * The built-in Certbot authenticators.
 */
export abstract class CertbotAuthenticator implements ICertbotAuthenticator {
  /**
   * Proves control with `http-01` challenge files in a web server's webroot.
   *
   * The web server must serve `/.well-known/acme-challenge/` from `path` on
   * port 80 and be running before the add-on's issue script. The setup script
   * creates `path` if it's missing. Wildcard domains aren't supported.
   *
   * @param path - The absolute path of the webroot directory
   * @returns The authenticator
   */
  public static webroot(path: string): CertbotAuthenticator {
    return new WebrootAuthenticator(path);
  }

  /**
   * Proves control with `http-01`, using Certbot's own web server on port 80.
   *
   * Port 80 must be free during issuance and every renewal, so hosts with a
   * web server should use `webroot` instead. Wildcard domains aren't
   * supported.
   *
   * @param props - Configuration properties
   * @returns The authenticator
   */
  public static standalone(
    props?: StandaloneAuthenticatorProps
  ): CertbotAuthenticator {
    return new StandaloneAuthenticator(props ?? {});
  }

  /**
   * Proves control with `dns-01` TXT records in a Route 53 hosted zone.
   *
   * Requires the `certbot-dns-route53` plugin. Supports wildcard domains, and
   * doesn't need DNS for the domains to point at the instance.
   *
   * @param zone - The hosted zone that contains every domain
   * @returns The authenticator
   */
  public static route53(zone: IHostedZone): CertbotAuthenticator {
    return new Route53Authenticator(zone);
  }

  /**
   * Prepares the authenticator for an add-on's certificate.
   *
   * @param starter - The starter being configured
   * @param domains - The certificate's domains, in order
   * @returns The arguments and setup commands for the add-on's scripts
   * @throws UnscopedValidationError if any domain is unsupported
   */
  public abstract bind(
    starter: Starter,
    domains: string[]
  ): CertbotAuthenticatorConfig;
}

/**
 * Proves control with challenge files in a webroot directory.
 */
class WebrootAuthenticator extends CertbotAuthenticator {
  public constructor(private readonly path: string) {
    super();
  }

  public bind(
    _starter: Starter,
    domains: string[]
  ): CertbotAuthenticatorConfig {
    if (!posix.isAbsolute(this.path)) {
      throw new UnscopedValidationError(
        `Webroot path must be absolute: ${this.path}`
      );
    }
    if (ShellCommands.hasUnsafeCharacters(this.path)) {
      throw new UnscopedValidationError(
        `Webroot path contains an unsafe character: ${this.path}`
      );
    }

    rejectWildcards(domains, "webroot");

    return {
      arguments: ["--webroot", "-w", this.path],
      setupCommands: [`mkdir -p ${ShellCommands.quote(this.path)} || exit 1`],
    };
  }
}

/**
 * Proves control with Certbot's own web server.
 */
class StandaloneAuthenticator extends CertbotAuthenticator {
  public constructor(private readonly props: StandaloneAuthenticatorProps) {
    super();
  }

  public bind(starter: Starter, domains: string[]): CertbotAuthenticatorConfig {
    rejectWildcards(domains, "standalone");

    if (this.props.openIngress ?? true) {
      const description = "Let's Encrypt HTTP-01 validation";
      starter.connections.allowFrom(Peer.anyIpv4(), Port.tcp(80), description);
      starter.connections.allowFrom(Peer.anyIpv6(), Port.tcp(80), description);
    }

    return { arguments: ["--standalone"] };
  }
}

/**
 * Proves control with TXT records in a Route 53 hosted zone.
 */
class Route53Authenticator extends CertbotAuthenticator {
  public constructor(private readonly zone: IHostedZone) {
    super();
  }

  public bind(starter: Starter, domains: string[]): CertbotAuthenticatorConfig {
    const zoneName = this.zone.zoneName;

    if (!Token.isUnresolved(zoneName)) {
      const zone = zoneName.toLowerCase().replace(/\.$/, "");
      for (const domain of domains) {
        const base = lowercase(stripWildcard(domain));
        if (
          !Token.isUnresolved(domain) &&
          base !== zone &&
          !base.endsWith(`.${zone}`)
        ) {
          throw new UnscopedValidationError(
            `Domain ${domain} is not in the hosted zone ${zoneName}`
          );
        }
      }
    }

    const recordNames = new Set(
      domains.map((d) => `_acme-challenge.${lowercase(stripWildcard(d))}`)
    );

    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["route53:ChangeResourceRecordSets"],
        resources: [this.zone.hostedZoneArn],
        conditions: {
          "ForAllValues:StringEquals": {
            "route53:ChangeResourceRecordSetsNormalizedRecordNames": [
              ...recordNames,
            ],
            "route53:ChangeResourceRecordSetsRecordTypes": ["TXT"],
            "route53:ChangeResourceRecordSetsActions": ["UPSERT", "DELETE"],
          },
        },
      })
    );

    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["route53:ListHostedZones", "route53:GetChange"],
        resources: ["*"],
      })
    );

    return { arguments: ["--dns-route53"] };
  }
}

/**
 * Where the add-on backs up and restores Certbot's state.
 */
export interface CertbotBackupOptions {
  /**
   * The bucket that holds the backup.
   *
   * The backup contains private keys. The bucket should block all public
   * access, use SSE-KMS default encryption, and have versioning enabled. An
   * imported bucket encrypted with a customer managed key must be given its
   * `encryptionKey`, or the instance gets no KMS grant.
   */
  readonly bucket: IBucket;

  /**
   * The object key of the backup tarball.
   *
   * The backup holds every certificate on the instance. Use a different key
   * for each instance to keep several backups in one bucket.
   *
   * @default "letsencrypt/backup.tar.gz"
   */
  readonly key?: string;
}

/**
 * A certificate for `CertbotAddOn` to obtain and renew.
 */
export interface CertbotCertificateOptions {
  /**
   * The certificate's domains.
   *
   * The first one, without any leading `*.`, names the certificate, so its
   * files are under `/etc/letsencrypt/live/<name>/`.
   */
  readonly domains: string[];

  /**
   * How control of the domains is proven.
   */
  readonly authenticator: ICertbotAuthenticator;
}

/**
 * Configuration properties for `CertbotAddOn`.
 */
export interface CertbotAddOnProps {
  /**
   * The certificates to obtain and renew.
   *
   * Each certificate is issued and renewed on its own, so a failure for one
   * doesn't hold up the others.
   */
  readonly certificates: CertbotCertificateOptions[];

  /**
   * The email address for the ACME account.
   *
   * Let's Encrypt uses it for account recovery and policy notices. It no
   * longer sends expiry warnings.
   *
   * @default - The account is registered without an email address
   */
  readonly email?: string;

  /**
   * Where to back up and restore Certbot's state.
   *
   * @default - No backup or restore
   */
  readonly backup?: CertbotBackupOptions;

  /**
   * Shell commands run after each new, renewed, or restored certificate.
   *
   * The commands are shared by every certificate. On first boot, they run
   * once for each certificate that was issued or restored.
   *
   * Each command gets its own deploy hook file, run in order with `set -eu`,
   * so a failing command doesn't stop the others. Put steps that depend on
   * each other in one command, joined with `&&`.
   *
   * Certbot sets the environment variable `RENEWED_LINEAGE` to the
   * certificate's directory and `RENEWED_DOMAINS` to its space-separated
   * domains. You can use these variables in your commands, for example to
   * act on only some certificates.
   *
   * @default - No commands
   */
  readonly deployCommands?: string[];

  /**
   * The priority for the restore, hooks, and account registration.
   *
   * @default 4
   */
  readonly setupPriority?: number;

  /**
   * The priority for the first issuances, or the deploy commands for
   * restored certificates.
   *
   * It runs late by default because webroot validation needs DNS and a
   * running web server. When every certificate uses Route 53 validation, it
   * can run earlier.
   *
   * @default 50
   */
  readonly issuePriority?: number;
}

/**
 * Obtains and renews Let's Encrypt certificates with Certbot.
 *
 * Each certificate is named after its first domain, without any leading
 * `*.`, so its files are under `/etc/letsencrypt/live/<name>/`. With
 * `backup`, Certbot's state is restored from S3 on boot and uploaded after
 * each new or renewed certificate, so a replacement instance reuses the
 * account and certificates instead of requesting new ones. A restored
 * certificate is replaced if its domains changed or it's due for renewal; if
 * that fails, the restored one stays in use. Changing a certificate's
 * authenticator doesn't update a restored certificate's renewal settings; run
 * `certbot reconfigure` on the instance to do that.
 *
 * A `Starter` supports only one `CertbotAddOn`. A second one would delete the
 * first one's deploy hooks and restore over its state; list every certificate
 * in one add-on instead.
 *
 * Certbot must already be installed when the setup script runs, and its
 * renewal timer must be enabled; this add-on does neither. Install both in
 * the AMI, or from an earlier script with `starter.addScript` and a priority
 * lower than `setupPriority`.
 *
 * This add-on was designed for single instances, such as an auto-scaling group
 * with a maximum desired count of 1. If you must apply this add-on to multiple
 * instances, use a different backup bucket for each.
 */
export class CertbotAddOn implements IStarterAddOn {
  /**
   * The certificates, with their domains lowercased.
   */
  private readonly certificates: Certificate[];

  /**
   * The configuration properties.
   */
  private readonly props: CertbotAddOnProps;

  /**
   * An add-on that obtains and renews Let's Encrypt certificates.
   *
   * @param props - Configuration properties
   * @throws UnscopedValidationError if `certificates` is empty, or any
   *   certificate has no domains
   * @throws UnscopedValidationError if any domain isn't a valid hostname,
   *   optionally starting with `*.`
   * @throws UnscopedValidationError if a domain appears twice, in one
   *   certificate or across certificates, or two certificates have the same
   *   name
   * @throws UnscopedValidationError if `email` or `backup.key` contains `"`,
   *   `$`, `` ` ``, `\`, or a newline
   * @throws UnscopedValidationError if `backup.key` is empty or starts with
   *   `/`
   * @throws UnscopedValidationError if `deployCommands` has more than 999
   *   entries, or any line of an entry is `END_OF_FILE`
   */
  public constructor(props: CertbotAddOnProps) {
    if (props.certificates.length === 0) {
      throw new UnscopedValidationError("At least one certificate is required");
    }

    // Certbot lowercases domains.
    this.certificates = props.certificates.map(({ domains, authenticator }) => {
      if (domains.length === 0) {
        throw new UnscopedValidationError(
          "Each certificate needs at least one domain"
        );
      }
      const lowercased = domains.map(lowercase);
      return {
        name: stripWildcard(lowercased[0]),
        domains: lowercased,
        authenticator,
      };
    });

    // A hostname with at least two labels, optionally starting with `*.`.
    const domainPattern =
      /^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i;

    const seen = new Set<string>();
    const names = new Set<string>();
    for (const { name, domains } of this.certificates) {
      for (const domain of domains) {
        if (Token.isUnresolved(domain)) {
          continue;
        }
        if (domain.length > 253 || !domainPattern.test(domain)) {
          throw new UnscopedValidationError(`Invalid domain: ${domain}`);
        }
        if (seen.has(domain)) {
          throw new UnscopedValidationError(`Duplicate domain: ${domain}`);
        }
        seen.add(domain);
      }
      if (!Token.isUnresolved(name)) {
        if (names.has(name)) {
          throw new UnscopedValidationError(
            `Duplicate certificate name: ${name}`
          );
        }
        names.add(name);
      }
    }

    const { email, backup, deployCommands = [] } = props;

    if (email !== undefined && ShellCommands.hasUnsafeCharacters(email)) {
      throw new UnscopedValidationError(
        `Email contains an unsafe character: ${email}`
      );
    }

    if (backup?.key !== undefined) {
      if (ShellCommands.hasUnsafeCharacters(backup.key)) {
        throw new UnscopedValidationError(
          `Backup key contains an unsafe character: ${backup.key}`
        );
      }
      if (backup.key === "" || backup.key.startsWith("/")) {
        throw new UnscopedValidationError(
          `Backup key must not be empty or start with "/": ${backup.key}`
        );
      }
    }

    if (deployCommands.length > 999) {
      throw new UnscopedValidationError(
        "At most 999 deploy commands are supported"
      );
    }

    // The heredoc delimiter ShellCommands.outputFile uses by default; a line
    // equal to it would end the hook file early.
    const delimiter = "END_OF_FILE";
    for (const command of deployCommands) {
      if (command.split("\n").includes(delimiter)) {
        throw new UnscopedValidationError(
          `A deploy command line cannot be ${delimiter}`
        );
      }
    }

    this.props = props;
  }

  public configure(starter: Starter): void {
    const { backup } = this.props;

    const configs = this.certificates.map(({ domains, authenticator }) =>
      authenticator.bind(starter, [...domains])
    );

    if (backup) {
      this.grantBackup(starter, backup);
    }

    starter.addScript(
      this.props.setupPriority ?? 4,
      ...this.renderSetup(configs.flatMap((c) => c.setupCommands ?? [])),
      ...this.renderHooks()
    );

    starter.addScript(
      this.props.issuePriority ?? 50,
      ...this.certificates.flatMap((certificate, index) =>
        this.renderIssue(certificate, configs[index])
      )
    );
  }

  /**
   * Adds the S3 grants for the backup.
   *
   * @param starter - The starter being configured
   * @param backup - The backup options
   */
  private grantBackup(starter: Starter, backup: CertbotBackupOptions): void {
    const { bucket, key = DEFAULT_BACKUP_KEY } = backup;

    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["s3:GetObject"],
        resources: [bucket.arnForObjects(key)],
      })
    );

    // The condition allows only the restore's listing, whose prefix is the
    // key, so no other key names in the bucket are visible.
    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["s3:ListBucket"],
        resources: [bucket.bucketArn],
        conditions: { StringEquals: { "s3:prefix": key } },
      })
    );

    // Also grants kms:Decrypt, which the download needs.
    bucket.grantPut(starter, key);
  }

  /**
   * Renders the commands that restore Certbot's state from S3.
   *
   * A listing that fails exits the subshell, so a transient error never looks
   * the same as a missing backup.
   *
   * @param backup - The backup options
   * @returns The shell commands
   */
  private renderRestore(backup: CertbotBackupOptions): string[] {
    const { bucket, key = DEFAULT_BACKUP_KEY } = backup;

    const aws = `aws --region ${bucket.env.region}`;
    const query = `Contents[?Key==\`${JSON.stringify(key)}\`].Key`;
    const url = ShellCommands.quote(`s3://${bucket.bucketName}/${key}`);

    return [
      `found=$(${aws} s3api list-objects-v2 --bucket ${ShellCommands.quote(
        bucket.bucketName
      )} --prefix ${ShellCommands.quote(key)} --query ${ShellCommands.quote(
        query
      )} --output text) || exit 1`,
      'if [ -n "$found" ] && [ "$found" != "None" ]; then',
      "  archive=$(mktemp) || exit 1",
      `  ${aws} s3 cp --only-show-errors ${url} "$archive" || { rm -f "$archive"; exit 1; }`,
      '  tar -xzf "$archive" -C /etc || { rm -f "$archive"; exit 1; }',
      '  rm -f "$archive"',
      "fi",
    ];
  }

  /**
   * Renders the setup script: restore, setup commands, and registration.
   *
   * @param setupCommands - Every authenticator's setup commands, in order
   * @returns The shell commands, in a subshell
   */
  private renderSetup(setupCommands: string[]): string[] {
    const { backup, email } = this.props;

    const contact =
      email === undefined
        ? "--register-unsafely-without-email"
        : `-m ${ShellCommands.quote(email)}`;

    return ShellCommands.subshell(
      [
        "umask 0077",
        ...(backup ? this.renderRestore(backup) : []),
        "umask 0022",
        ...setupCommands,
        "if ! find /etc/letsencrypt/accounts -name regr.json 2>/dev/null | grep -q .; then",
        `  certbot register --non-interactive --agree-tos --no-eff-email ${contact} || exit 1`,
        "fi",
        `touch ${MARKER}`,
      ],
      '|| echo "Unable to set up Certbot" >&2'
    );
  }

  /**
   * Renders the commands that write the deploy hooks.
   *
   * Removes any `10-shady-island-run-*` files, then writes one per deploy
   * command and the backup hook. Runs at the top level, outside the setup
   * subshell, because the files are written with heredocs.
   *
   * @returns The shell commands
   */
  private renderHooks(): string[] {
    const { backup, deployCommands = [] } = this.props;

    const lines = [
      `mkdir -p ${HOOK_DIRECTORY}`,
      `rm -f ${HOOK_DIRECTORY}/${RUN_HOOK_PREFIX}* ${BACKUP_HOOK}`,
    ];

    deployCommands.forEach((command, index) => {
      const file = `${HOOK_DIRECTORY}/${this.runHook(index)}`;
      lines.push(
        ...ShellCommands.outputFile(`#!/bin/sh\nset -eu\n${command}`, file),
        `chmod 0700 ${file}`
      );
    });

    if (backup) {
      lines.push(
        ...ShellCommands.outputFile(this.renderBackupHook(backup), BACKUP_HOOK),
        `chmod 0700 ${BACKUP_HOOK}`
      );
    }

    return lines;
  }

  /**
   * Gets the file name of a deploy command's hook.
   *
   * @param index - The index of the command in `deployCommands`
   * @returns The file name, such as `10-shady-island-run-001`
   */
  private runHook(index: number): string {
    return `${RUN_HOOK_PREFIX}${String(index + 1).padStart(3, "0")}`;
  }

  /**
   * Renders the deploy hook that uploads Certbot's state to S3.
   *
   * @param backup - The backup options
   * @returns The contents of the hook file
   */
  private renderBackupHook(backup: CertbotBackupOptions): string {
    const { bucket, key = DEFAULT_BACKUP_KEY } = backup;

    const url = ShellCommands.quote(`s3://${bucket.bucketName}/${key}`);

    return [
      "#!/bin/sh",
      "set -eu",
      "umask 0077",
      "archive=$(mktemp)",
      `trap 'rm -f "$archive"' EXIT`,
      'tar -czf "$archive" -C /etc letsencrypt',
      `aws --region ${bucket.env.region} s3 cp --only-show-errors "$archive" ${url}`,
    ].join("\n");
  }

  /**
   * Renders one certificate's part of the issue script: first issuance, or
   * the deploy commands for a restored certificate.
   *
   * Certbot decides whether to keep, renew, or replace a restored certificate.
   * The script detects a new certificate by the target of its `cert.pem` link,
   * which Certbot changes each time. If Certbot fails, the script deploys the
   * restored certificate as is.
   *
   * @param certificate - The certificate
   * @param config - The certificate's authenticator configuration
   * @returns The shell commands, in a subshell
   */
  private renderIssue(
    certificate: Certificate,
    config: CertbotAuthenticatorConfig
  ): string[] {
    const { backup, deployCommands = [] } = this.props;
    const { name, domains } = certificate;

    const certonly = [
      "certbot certonly --non-interactive",
      "--keep-until-expiring --renew-with-new-domains",
      `--cert-name ${ShellCommands.quote(name)}`,
      ...domains.map((d) => `-d ${ShellCommands.quote(d)}`),
      ...config.arguments.map((a) => ShellCommands.quote(a)),
    ].join(" ");

    const certificateFile = ShellCommands.quote(
      `/etc/letsencrypt/live/${name}/cert.pem`
    );

    const steps = [
      `if [ ! -e ${MARKER} ]; then`,
      '  echo "Certbot setup did not finish; not requesting a certificate" >&2',
      "  exit 1",
      "fi",
      `export RENEWED_LINEAGE=${ShellCommands.quote(
        `/etc/letsencrypt/live/${name}`
      )}`,
      `export RENEWED_DOMAINS=${ShellCommands.quote(domains.join(" "))}`,
      `previous=$(readlink ${certificateFile})`,
      `if ! ${certonly}; then`,
      `  [ -e ${certificateFile} ] || exit 1`,
      `  echo "Unable to update the certificate for ${name}; using the existing one" >&2`,
      // The existing certificate's domains can differ from the configured ones.
      `  RENEWED_DOMAINS=$(openssl x509 -in ${certificateFile} -noout -text | grep -o 'DNS:[^, ]*' | cut -d : -f 2 | paste -s -d ' ' -)`,
      "fi",
    ];

    if (deployCommands.length > 0) {
      steps.push(
        `for hook in ${HOOK_DIRECTORY}/${RUN_HOOK_PREFIX}*; do`,
        '  [ -x "$hook" ] || continue',
        '  "$hook" || echo "Deploy hook $hook failed" >&2',
        "done"
      );
    }

    if (backup) {
      steps.push(
        `if [ "$(readlink ${certificateFile})" != "$previous" ]; then`,
        `  ${BACKUP_HOOK} || exit 1`,
        "fi"
      );
    }

    return ShellCommands.subshell(
      steps,
      `|| echo "Unable to issue or deploy the certificate for ${name}" >&2`
    );
  }
}
