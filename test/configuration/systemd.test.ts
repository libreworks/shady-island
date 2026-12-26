import { Errors } from "aws-cdk-lib";
import { Unit } from "../../src/configuration/systemd";

describe("Unit", () => {
  describe("#addCategory", () => {
    test("returns itself", () => {
      const unit = new Unit();
      expect(unit.addCategory("Unit", {})).toBe(unit);
    });

    test("copies the settings", () => {
      const settings: Record<string, string> = { Type: "oneshot" };
      const unit = new Unit().addCategory("Service", settings);
      settings.Type = "simple";
      expect(unit.render()).toBe("[Service]\nType=oneshot");
    });

    test.each([
      ["a category name", "Ser\nvice", {}],
      ["a key", "Service", { "Ty\npe": "oneshot" }],
      ["a value", "Service", { Type: "oneshot\nExecStart=/bin/sh" }],
      ["a value with a carriage return", "Service", { Type: "one\rshot" }],
    ])("throws for a newline in %s", (_, name, settings) => {
      expect(() => new Unit().addCategory(name, settings)).toThrow(/newline/);
    });

    test("throws a validation error", () => {
      expect.assertions(1);
      try {
        new Unit().addCategory("Ser\nvice", {});
      } catch (e) {
        expect(Errors.isValidationError(e)).toBe(true);
      }
    });

    test.each(["[Service]", "Serv]ice"])(
      "throws for brackets in the category name %j",
      (name) => {
        expect(() => new Unit().addCategory(name, {})).toThrow(/brackets/);
      }
    );
  });

  describe("#render", () => {
    test("renders nothing without categories", () => {
      expect(new Unit().render()).toBe("");
    });

    test("renders a category without settings", () => {
      expect(new Unit().addCategory("Install", {}).render()).toBe("[Install]");
    });

    test("renders categories in order, separated by an empty line", () => {
      const unit = new Unit()
        .addCategory("Unit", {
          Description: "Example",
          After: "network-online.target nss-lookup.target",
        })
        .addCategory("Service", { Type: "oneshot", ExecStart: "/bin/true" })
        .addCategory("Install", { WantedBy: "multi-user.target" });
      expect(unit.render()).toBe(
        [
          "[Unit]",
          "Description=Example",
          "After=network-online.target nss-lookup.target",
          "",
          "[Service]",
          "Type=oneshot",
          "ExecStart=/bin/true",
          "",
          "[Install]",
          "WantedBy=multi-user.target",
        ].join("\n")
      );
    });
  });
});
