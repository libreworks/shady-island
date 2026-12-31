import type { IBucket } from "aws-cdk-lib/aws-s3";
import { ShellCommands } from "../commands";
import { IStarterAddOn, Starter } from "../starter";
import type { SinglePriorityProps } from "./types";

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
