import type { IFileSystem } from "aws-cdk-lib/aws-efs";
import { ShellCommands } from "../commands";
import { IStarterAddOn, Starter } from "../starter";
import type { FileSystemOptions, SinglePriorityProps } from "./types";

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
