import * as path from "node:path";
import { UnscopedValidationError } from "aws-cdk-lib";
import type { IVolume } from "aws-cdk-lib/aws-ec2";
import { PolicyStatement } from "aws-cdk-lib/aws-iam";
import { ShellCommands } from "../commands";
import type { FormatOptions } from "../filesystem";
import { IStarterAddOn, Starter } from "../starter";
import type { FileSystemOptions, SinglePriorityProps } from "./types";

/**
 * The device names in use by this add-on, by `Starter`.
 */
const usedDeviceNames = new WeakMap<Starter, Set<string>>();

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
   * An option can't contain whitespace, a comma, `"`, `$`, `` ` ``, or `\`.
   *
   * @default - ["defaults", "nofail"]
   */
  readonly mountOptions?: string[];

  /**
   * The device name passed to `attach-volume`, from `/dev/xvdf` to `/dev/xvdp`.
   *
   * On Xen instances, the volume appears at this path. On Nitro instances,
   * the volume is found by its ID instead, and this name is only recorded by
   * EC2.
   *
   * On every instance type, EC2 rejects a name that's already in use on the
   * instance. If an instance has several volumes, give each its own name.
   *
   * Names such as `/dev/sdf` aren't supported, because on Xen instances the
   * volume can appear as `/dev/xvdf` instead.
   *
   * @default - "/dev/xvdf"
   */
  readonly deviceName?: string;
}

/**
 * An add-on that attaches an EBS volume, formats it if blank, and mounts it.
 *
 * On first boot, the instance attaches the volume to itself, waiting for any
 * previous instance to release it. If the volume is blank, meaning that
 * no filesystem is found and its first MiB is all zeros, it is formatted, and
 * then `chown`, `chgrp`, and `chmod` are applied to the mount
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
   *   `^/dev/xvd[f-p]$`
   * @throws UnscopedValidationError if `mountOptions` is empty, or any entry
   *   contains whitespace, a comma, `"`, `$`, `` ` ``, or `\`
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
    if (deviceName !== undefined && !/^\/dev\/xvd[f-p]$/.test(deviceName)) {
      throw new UnscopedValidationError(
        `Invalid device name: ${deviceName}. Use a name from /dev/xvdf to /dev/xvdp`
      );
    }
    if (mountOptions !== undefined) {
      if (mountOptions.length === 0) {
        throw new UnscopedValidationError("Mount options cannot be empty");
      }
      for (const option of mountOptions) {
        if (
          option === "" ||
          /[\s,]/.test(option) ||
          ShellCommands.hasUnsafeCharacters(option)
        ) {
          throw new UnscopedValidationError(`Invalid mount option: ${option}`);
        }
      }
    }
  }

  public configure(starter: Starter): void {
    this.reserveDeviceName(starter);

    this.volume.grantAttachVolume(starter);
    starter.grantPrincipal.addToPrincipalPolicy(
      new PolicyStatement({
        actions: ["ec2:DescribeVolumes"],
        resources: ["*"],
      })
    );

    const aws = `aws --region ${this.volume.env.region} ec2`;
    const { type, mkfsOptions = [] } = this.props.filesystem;
    const { deviceName } = this;
    const { mountOptions = ["defaults", "nofail"] } = this.props;
    // Quoting passes each option to mkfs as one argument, exactly as written.
    const quoted = mkfsOptions.map((o) => ShellCommands.quote(o));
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

      // Format the volume only if it's blank. blkid exits with 2 if it finds no
      // filesystem, but also if it can't read the device. So count the zero
      // bytes in the first MiB, which is all zeros on a new EBS volume. Data
      // or a read error lowers the count, and the volume isn't formatted.
      "formatted=0",
      "blkidStatus=0",
      'blkid -p "$device" > /dev/null || blkidStatus=$?',
      'if [ "$blkidStatus" -eq 2 ]; then',
      "  zeros=$(head -c 1048576 \"$device\" | LC_ALL=C tr -dc '\\000' | wc -c)",
      '  if [ "$zeros" -ne 1048576 ]; then',
      '    echo "No filesystem found on $device, but it is unreadable or not blank; not formatting it" >&2',
      "    exit 1",
      "  fi",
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
   * The device name passed to `attach-volume`.
   */
  private get deviceName(): string {
    return this.props.deviceName ?? "/dev/xvdf";
  }

  /**
   * Reserves the device name, so that no other add-on on the starter uses it.
   *
   * @param starter - The starter being configured
   * @throws UnscopedValidationError if the device name is already reserved
   */
  private reserveDeviceName(starter: Starter): void {
    const names = usedDeviceNames.get(starter) ?? new Set<string>();
    if (names.has(this.deviceName)) {
      throw new UnscopedValidationError(
        `Device name is already in use by another volume: ${this.deviceName}. Set a different deviceName for each volume`
      );
    }
    usedDeviceNames.set(starter, names.add(this.deviceName));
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
