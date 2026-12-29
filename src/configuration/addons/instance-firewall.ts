import { Lazy } from "aws-cdk-lib";
import type { IFirewallRules } from "../firewall";
import { IStarterAddOn, Starter } from "../starter";
import type { SinglePriorityProps } from "./types";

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
