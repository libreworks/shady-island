import { Errors } from "aws-cdk-lib";
import { FileSystemType } from "../../src/configuration/filesystem";

describe("FileSystemType", () => {
  test.each([
    [FileSystemType.XFS, "xfs"],
    [FileSystemType.EXT4, "ext4"],
    [FileSystemType.BTRFS, "btrfs"],
  ])("has the name %#", (type, name) => {
    expect(type.name).toBe(name);
  });

  describe(".of", () => {
    test("returns a type with the name", () => {
      expect(FileSystemType.of("f2fs").name).toBe("f2fs");
    });

    test.each(["", "ext 4", "a/b", "xfs;reboot", "$(reboot)", "XFS", "ext-4"])(
      "throws for %j",
      (name) => {
        expect(() => FileSystemType.of(name)).toThrow(/Invalid filesystem/);
      }
    );

    test("throws a validation error", () => {
      expect.assertions(1);
      try {
        FileSystemType.of("a b");
      } catch (e) {
        expect(Errors.isValidationError(e)).toBe(true);
      }
    });
  });
});
