import { escape } from "mysql2";

const adminArn = "arn:admin";
const secrets: Record<string, object> = {
  [adminArn]: {
    host: "db.example.com",
    port: 3306,
    username: "admin",
    password: "admin-password",
  },
  "arn:owner": { username: "owner", password: "owner-password" },
  "arn:reader": { username: "reader", password: "reader-password" },
  "arn:unprivileged": { username: "guest", password: "guest-password" },
  "arn:special": { username: "special", password: "it's a \\ tricky? one" },
};

const mockExecute = jest.fn();
const mockEnd = jest.fn();
const mockSend = jest.fn();

jest.mock("mysql2/promise", () => ({
  createConnection: async () => ({
    escape,
    execute: mockExecute,
    end: mockEnd,
  }),
}));
jest.mock("@aws-sdk/client-secrets-manager", () => ({
  SecretsManagerClient: jest.fn(() => ({ send: mockSend })),
  GetSecretValueCommand: jest.fn((input) => ({ input })),
}));
jest.mock("../../../src/rds/triggers/util", () => ({
  ...jest.requireActual("../../../src/rds/triggers/util"),
  readRemote: async () => Buffer.from("certificate"),
}));

/** Counts the placeholders in a statement, ignoring any in string literals. */
function countPlaceholders(sql: string): number {
  const withoutLiterals = sql.replace(/'(?:[^'\\]|\\.|'')*'/gs, "");
  return withoutLiterals.split("?").length - 1;
}

/** Rejects surplus bind parameters, as mysql2 does. */
async function executeStrictly(sql: string, parameters: unknown[] = []) {
  const expected = countPlaceholders(sql);
  if (parameters.length > expected) {
    throw new RangeError(
      `Too many bind parameters: expected at most ${expected}, received ${parameters.length}`
    );
  }
  return [[], []];
}

describe("MySQL trigger handler", () => {
  const originalEnv = process.env;

  /** Runs the handler and returns the SQL statements it executed. */
  async function run(env: Record<string, string>): Promise<string[]> {
    process.env = {
      ...originalEnv,
      ADMIN_SECRET_ARN: adminArn,
      DB_NAME: "app",
      ...env,
    };
    // The handler reads its environment when the module loads.
    jest.resetModules();
    const { handler } = jest.requireActual<{ handler: () => Promise<void> }>(
      "../../../src/rds/triggers/mysql.handler"
    );
    await handler();
    return mockExecute.mock.calls.map(([sql]) => sql);
  }

  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation();
    mockExecute.mockImplementation(executeStrictly);
    mockSend.mockImplementation(async ({ input }) => ({
      SecretString: JSON.stringify(secrets[input.SecretId]),
    }));
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  test("creates only the database without user secrets", async () => {
    expect(await run({ DB_COLLATION: "utf8mb4_bin" })).toEqual([
      "CREATE DATABASE IF NOT EXISTS app CHARACTER SET utf8mb4 COLLATE utf8mb4_bin",
      "FLUSH PRIVILEGES",
    ]);
    expect(mockEnd).toHaveBeenCalledTimes(1);
  });

  describe.each([
    {
      kind: "owner",
      variable: "OWNER_SECRETS",
      arn: "arn:owner",
      user: "'owner'@'%'",
      password: "'owner-password'",
      grants: ["GRANT ALL PRIVILEGES ON app.* TO 'owner'@'%'"],
    },
    {
      kind: "reader",
      variable: "READER_SECRETS",
      arn: "arn:reader",
      user: "'reader'@'%'",
      password: "'reader-password'",
      grants: ["GRANT SELECT, SHOW VIEW ON app.* TO 'reader'@'%'"],
    },
    {
      kind: "unprivileged",
      variable: "UNPRIVILEGED_SECRETS",
      arn: "arn:unprivileged",
      user: "'guest'@'%'",
      password: "'guest-password'",
      grants: [],
    },
  ])("$kind user", ({ variable, arn, user, password, grants }) => {
    const create = `CREATE USER IF NOT EXISTS ${user} IDENTIFIED BY ${password}`;
    const alter = `ALTER USER ${user} IDENTIFIED BY ${password}`;

    test.each([
      { resetPasswords: "false", userStatements: [create] },
      { resetPasswords: "true", userStatements: [create, alter] },
    ])(
      "is set up when RESET_PASSWORDS is $resetPasswords",
      async ({ resetPasswords, userStatements }) => {
        const statements = await run({
          [variable]: JSON.stringify([arn]),
          RESET_PASSWORDS: resetPasswords,
        });
        expect(statements).toEqual([
          "CREATE DATABASE IF NOT EXISTS app CHARACTER SET utf8mb4",
          ...userStatements,
          ...grants,
          "FLUSH PRIVILEGES",
        ]);
      }
    );
  });

  test("escapes quotes and backslashes in passwords", async () => {
    const statements = await run({
      OWNER_SECRETS: JSON.stringify(["arn:special"]),
      RESET_PASSWORDS: "true",
    });
    const literal = String.raw`'it\'s a \\ tricky? one'`;
    expect(statements).toContain(
      `CREATE USER IF NOT EXISTS 'special'@'%' IDENTIFIED BY ${literal}`
    );
    expect(statements).toContain(
      `ALTER USER 'special'@'%' IDENTIFIED BY ${literal}`
    );
  });
});
