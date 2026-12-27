import { UnscopedValidationError } from "aws-cdk-lib";

/**
 * A filesystem type that `mkfs -t` can create and `fstab` can mount.
 *
 * Common types are available as constants. Any other type the instance
 * supports can be named with `FileSystemType.of`. ZFS is not supported,
 * because it is created with `zpool create`, not `mkfs -t`.
 */
export class FileSystemType {
  /**
   * The XFS filesystem, the default on Amazon Linux and RHEL.
   */
  public static readonly XFS = new FileSystemType("xfs");

  /**
   * The ext4 filesystem, the default on Debian and Ubuntu.
   */
  public static readonly EXT4 = new FileSystemType("ext4");

  /**
   * The Btrfs filesystem.
   */
  public static readonly BTRFS = new FileSystemType("btrfs");

  /**
   * A filesystem type with no constant, such as `f2fs`.
   *
   * @param name - The type name accepted by `mkfs -t` and `fstab`
   * @returns The filesystem type
   * @throws UnscopedValidationError if the name does not match `^[a-z0-9]+$`
   */
  public static of(name: string): FileSystemType {
    if (!/^[a-z0-9]+$/.test(name)) {
      throw new UnscopedValidationError(`Invalid filesystem type: ${name}`);
    }
    return new FileSystemType(name);
  }

  /**
   * @param name - The type name accepted by `mkfs -t` and `fstab`
   */
  private constructor(public readonly name: string) {}
}

/**
 * Options for formatting a blank volume.
 */
export interface FormatOptions {
  /**
   * The filesystem to create.
   */
  readonly type: FileSystemType;

  /**
   * Extra arguments passed to `mkfs`, before the device.
   *
   * Each entry is quoted and passed to `mkfs` as exactly one argument, so put
   * a flag and its value in separate entries: `["-L", "app files"]`, not
   * `["-L app files"]`. The shell doesn't interpret anything in an entry.
   *
   * To label the filesystem, pass the flag for its type here, e.g.
   * `["-L", "data"]` for ext4, xfs, or btrfs. Volumes are mounted by UUID,
   * so a label is never required.
   *
   * @default - No extra arguments
   */
  readonly mkfsOptions?: string[];
}
