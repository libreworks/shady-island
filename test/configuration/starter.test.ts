import { App, Stack } from "aws-cdk-lib";
import { Template } from "aws-cdk-lib/assertions";
import { AutoScalingGroup } from "aws-cdk-lib/aws-autoscaling";
import {
  Instance,
  InstanceType,
  LaunchTemplate,
  MachineImage,
  Peer,
  Port,
  SecurityGroup,
  UserData,
  Vpc,
} from "aws-cdk-lib/aws-ec2";
import { ManagedPolicy, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Starter, IStarterAddOn } from "../../src/configuration/starter";

class TestAddOn implements IStarterAddOn {
  public static readonly COMMANDS = [
    "mount -t tmpfs -o noexec,nosuid,nodev tmpfs /tmp",
    "apt update",
    "apt install nfs-common",
  ];

  configure(starter: Starter): void {
    starter.addScript(0, ...TestAddOn.COMMANDS);
    starter.connections.allowFrom(Peer.anyIpv4(), Port.tcp(22));
    const policy = ManagedPolicy.fromAwsManagedPolicyName(
      "AmazonSSMManagedInstanceCore"
    );
    (starter.grantPrincipal as Role).addManagedPolicy(policy);
  }
}

class ScriptAddOn implements IStarterAddOn {
  public constructor(
    private readonly calls: string[],
    private readonly priority: number,
    private readonly commands: string[]
  ) {}

  configure(starter: Starter): void {
    this.calls.push(this.commands.join(";"));
    starter.addScript(this.priority, ...this.commands);
  }
}

describe("Starter", () => {
  const fixtures = () => {
    const app = new App();
    const stack = new Stack(app, "Stack");
    const vpc = new Vpc(stack, "VPC", {});
    const machineImage = MachineImage.latestAmazonLinux2023();
    const instanceType = new InstanceType("t4g.small");
    return { app, stack, vpc, machineImage, instanceType };
  };

  describe("#forAutoScalingGroup", () => {
    test("returns a Starter", () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const asg = new AutoScalingGroup(stack, "ASG", {
        vpc,
        machineImage,
        instanceType,
      });
      const actual = Starter.forAutoScalingGroup(asg);
      expect(actual).toBeInstanceOf(Starter);
    });

    test("uses the group's grant principal, connections, and user data", () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const asg = new AutoScalingGroup(stack, "ASG", {
        vpc,
        machineImage,
        instanceType,
      });
      const actual = Starter.forAutoScalingGroup(asg);
      actual.addScript(0, "echo Hello");
      expect(actual.grantPrincipal).toBe(asg.grantPrincipal);
      expect(actual.connections).toBe(asg.connections);
      expect(stack.resolve(asg.userData.render())).toBe(
        "#!/bin/bash\necho Hello"
      );
    });
  });

  describe("#forLaunchTemplate", () => {
    test("returns a Starter", () => {
      const { stack, machineImage, instanceType } = fixtures();
      const userData = UserData.forLinux();
      const template = new LaunchTemplate(stack, "Template", {
        userData,
        machineImage,
        instanceType,
      });
      const actual = Starter.forLaunchTemplate(template);
      expect(actual).toBeInstanceOf(Starter);
    });

    test("uses the template's grant principal, connections, and user data", () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const template = new LaunchTemplate(stack, "Template", {
        userData: UserData.forLinux(),
        machineImage,
        instanceType,
        securityGroup: new SecurityGroup(stack, "SG", { vpc }),
        role: new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        }),
      });
      const actual = Starter.forLaunchTemplate(template);
      actual.addScript(0, "echo Hello");
      expect(actual.grantPrincipal).toBe(template.grantPrincipal);
      expect(actual.connections).toBe(template.connections);
      expect(stack.resolve(template.userData!.render())).toBe(
        "#!/bin/bash\necho Hello"
      );
    });

    test("throws on connections when the template has no security group", () => {
      const { stack, machineImage, instanceType } = fixtures();
      const template = new LaunchTemplate(stack, "Template", {
        userData: UserData.forLinux(),
        machineImage,
        instanceType,
      });
      const actual = Starter.forLaunchTemplate(template);
      expect(() => actual.connections).toThrow(/securityGroup/);
    });

    test("throws error when missing user data", () => {
      const { stack, machineImage, instanceType } = fixtures();
      const template = new LaunchTemplate(stack, "Template", {
        machineImage,
        instanceType,
      });
      expect(() => Starter.forLaunchTemplate(template)).toThrow({
        name: "ValidationError",
        message: "You must supply a Launch Template with user data",
      });
    });
  });

  describe("#forInstance", () => {
    test("returns a Starter", () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const instance = new Instance(stack, "Instance", {
        vpc,
        instanceType,
        machineImage,
      });
      const actual = Starter.forInstance(instance);
      expect(actual).toBeInstanceOf(Starter);
    });

    test("uses the instance's grant principal, connections, and user data", () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const instance = new Instance(stack, "Instance", {
        vpc,
        instanceType,
        machineImage,
      });
      const actual = Starter.forInstance(instance);
      actual.addScript(0, "echo Hello");
      expect(actual.grantPrincipal).toBe(instance.grantPrincipal);
      expect(actual.connections).toBe(instance.connections);
      expect(stack.resolve(instance.userData.render())).toBe(
        "#!/bin/bash\necho Hello"
      );
    });
  });

  describe("#addScript", () => {
    const addScriptFixtures = () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const instance = new Instance(stack, "Instance", {
        vpc,
        instanceType,
        machineImage,
      });
      const starter = Starter.forInstance(instance);
      return { stack, vpc, machineImage, instanceType, instance, starter };
    };

    test("provides a fluent interface and orders lines", () => {
      const { starter } = addScriptFixtures();
      const command1 = "echo Hello";
      const command2 = "echo Goodbye";
      const actual = starter.addScript(40, command2);
      expect(actual).toBe(starter);
      actual.addScript(20, command1);
      expect(starter.orderedLines).toStrictEqual([command1, command2]);
    });

    test("orders lines without the fluent interface", () => {
      const { starter } = addScriptFixtures();
      const commands1 = ["cd /tmp", "touch foobar"];
      const commands2 = ["mkdir -p /run/secrets", "touch /run/secrets/thing"];
      starter.addScript(20, ...commands1);
      starter.addScript(10, ...commands2);
      const expected = [...commands2, ...commands1];
      expect(starter.orderedLines).toStrictEqual(expected);
    });

    test("only registers a token with the user data once", () => {
      const { instance, starter } = addScriptFixtures();
      const spy = jest.spyOn(instance.userData, "addCommands");
      const commands1 = ["cd /tmp", "touch foobar"];
      const commands2 = ["mkdir -p /run/secrets", "touch /run/secrets/thing"];
      const commands3 = ["apt update", "apt install unzip"];
      starter.addScript(20, ...commands1);
      starter.addScript(50, ...commands3);
      starter.addScript(10, ...commands2);
      const expected = [...commands2, ...commands1, ...commands3];
      expect(starter.orderedLines).toStrictEqual(expected);
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });

    test("keeps insertion order for equal priorities", () => {
      const { starter } = addScriptFixtures();
      starter.addScript(10, "first");
      starter.addScript(5, "earlier");
      starter.addScript(10, "second");
      starter.addScript(10, "third");
      expect(starter.orderedLines).toStrictEqual([
        "earlier",
        "first",
        "second",
        "third",
      ]);
    });

    test("orders negative and extreme priorities", () => {
      const { starter } = addScriptFixtures();
      starter.addScript(0, "zero");
      starter.addScript(Number.MAX_SAFE_INTEGER, "last");
      starter.addScript(-5000000, "negative");
      starter.addScript(Number.MIN_SAFE_INTEGER, "first");
      expect(starter.orderedLines).toStrictEqual([
        "first",
        "negative",
        "zero",
        "last",
      ]);
    });

    test("places its block where the first script was added", () => {
      const { stack, instance, starter } = addScriptFixtures();
      instance.userData.addCommands("echo before");
      starter.addScript(10, "echo ten");
      instance.userData.addCommands("echo after");
      starter.addScript(5, "echo five");
      expect(stack.resolve(instance.userData.render())).toBe(
        "#!/bin/bash\necho before\necho five\necho ten\necho after"
      );
    });

    test("leaves the user data unchanged without scripts", () => {
      const { stack, instance, starter } = addScriptFixtures();
      expect(starter.orderedLines).toStrictEqual([]);
      expect(stack.resolve(instance.userData.render())).toBe("#!/bin/bash");
    });

    test("returns a copy from orderedLines", () => {
      const { starter } = addScriptFixtures();
      starter.addScript(10, "echo Hello");
      const lines = starter.orderedLines;
      lines.push("echo Injected");
      expect(starter.orderedLines).toStrictEqual(["echo Hello"]);
    });
  });

  describe("#withAddOns", () => {
    const withAddOnsFixtures = () => {
      const { stack, vpc, machineImage, instanceType } = fixtures();
      const launchTemplate = new LaunchTemplate(stack, "Instance", {
        userData: UserData.forLinux(),
        instanceType,
        machineImage,
        securityGroup: new SecurityGroup(stack, "SG", { vpc }),
        role: new Role(stack, "Role", {
          assumedBy: new ServicePrincipal("ec2.amazonaws.com"),
        }),
      });
      const starter = Starter.forLaunchTemplate(launchTemplate);
      return {
        stack,
        vpc,
        machineImage,
        instanceType,
        launchTemplate,
        starter,
      };
    };

    test("returns itself and records the add-on's commands", () => {
      const { starter } = withAddOnsFixtures();
      const actual = starter.withAddOns(new TestAddOn());
      expect(actual).toBe(starter);
      expect(starter.orderedLines).toStrictEqual(TestAddOn.COMMANDS);
    });

    test("returns itself and changes nothing without add-ons", () => {
      const { stack, launchTemplate, starter } = withAddOnsFixtures();
      const actual = starter.withAddOns();
      expect(actual).toBe(starter);
      expect(starter.orderedLines).toStrictEqual([]);
      expect(stack.resolve(launchTemplate.userData!.render())).toBe(
        "#!/bin/bash"
      );
    });

    test("configures add-ons in order and interleaves their scripts", () => {
      const { starter } = withAddOnsFixtures();
      const calls: string[] = [];
      starter.withAddOns(
        new ScriptAddOn(calls, 20, ["echo a1", "echo a2"]),
        new ScriptAddOn(calls, 10, ["echo b1"]),
        new ScriptAddOn(calls, 20, ["echo c1"])
      );
      expect(calls).toStrictEqual(["echo a1;echo a2", "echo b1", "echo c1"]);
      expect(starter.orderedLines).toStrictEqual([
        "echo b1",
        "echo a1",
        "echo a2",
        "echo c1",
      ]);
    });

    test("synthesizes the Launch Template as expected", () => {
      const { stack, starter } = withAddOnsFixtures();
      starter.withAddOns(new TestAddOn());
      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::EC2::LaunchTemplate", {
        LaunchTemplateData: {
          UserData: {
            "Fn::Base64": `#!/bin/bash\n${TestAddOn.COMMANDS.join("\n")}`,
          },
        },
      });
    });

    test("synthesizes the IAM Role as expected", () => {
      const { stack, starter } = withAddOnsFixtures();
      starter.withAddOns(new TestAddOn());
      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::IAM::Role", {
        ManagedPolicyArns: [
          {
            "Fn::Join": [
              "",
              [
                "arn:",
                { Ref: "AWS::Partition" },
                ":iam::aws:policy/AmazonSSMManagedInstanceCore",
              ],
            ],
          },
        ],
      });
    });

    test("synthesizes the security group as expected", () => {
      const { stack, vpc, starter } = withAddOnsFixtures();
      starter.withAddOns(new TestAddOn());
      const template = Template.fromStack(stack);
      template.hasResourceProperties("AWS::EC2::SecurityGroup", {
        SecurityGroupIngress: [
          {
            CidrIp: "0.0.0.0/0",
            Description: "from 0.0.0.0/0:22",
            FromPort: 22,
            IpProtocol: "tcp",
            ToPort: 22,
          },
        ],
        VpcId: stack.resolve(vpc.vpcId),
      });
    });
  });
});
