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
