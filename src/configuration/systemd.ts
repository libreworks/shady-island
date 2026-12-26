import { UnscopedValidationError } from "aws-cdk-lib";

/**
 * A builder for the contents of a systemd unit file.
 *
 * Each category becomes a section such as `[Unit]` or `[Service]`, rendered
 * in the order added. Settings that take several values, such as `Before=`,
 * `RequiredBy=`, or `Environment=`, accept a space-separated list in a single
 * entry.
 *
 * @see https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html
 */
export class Unit {
  /**
   * Throws if a name or value would break the unit file's line structure.
   *
   * @param text - The category name, key, or value to check
   * @throws UnscopedValidationError if `text` contains a newline
   */
  private static validate(text: string): void {
    if (/[\r\n]/.test(text)) {
      throw new UnscopedValidationError(
        `Unit file text cannot contain a newline: ${text}`
      );
    }
  }

  readonly #categories: [string, Record<string, string>][] = [];

  /**
   * Adds a category of settings to the unit file.
   *
   * The settings are copied, so later changes to `settings` have no effect.
   *
   * @param name - The category name without brackets, e.g. `Service`
   * @param settings - The settings in the category, by key
   * @returns This unit, for chaining
   * @throws UnscopedValidationError if the name, a key, or a value contains
   *   a newline, or if the name contains `[` or `]`
   */
  public addCategory(name: string, settings: Record<string, string>): Unit {
    Unit.validate(name);
    if (/[[\]]/.test(name)) {
      throw new UnscopedValidationError(
        `Unit file category cannot contain brackets: ${name}`
      );
    }
    for (const [key, value] of Object.entries(settings)) {
      Unit.validate(key);
      Unit.validate(value);
    }
    this.#categories.push([name, { ...settings }]);
    return this;
  }

  /**
   * Renders the unit file contents.
   *
   * Categories are separated by an empty line.
   *
   * @returns The unit file contents
   */
  public render(): string {
    return this.#categories
      .map(([name, settings]) =>
        [
          `[${name}]`,
          ...Object.entries(settings).map(([key, value]) => `${key}=${value}`),
        ].join("\n")
      )
      .join("\n\n");
  }
}
