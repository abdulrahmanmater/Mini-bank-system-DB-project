import test from "node:test";
import assert from "node:assert/strict";

import { buildEnv } from "../src/config/env-schema";

const baseSource = (): Record<string, string | undefined> => ({
  NODE_ENV: "development",
  PORT: "3000",
  DB_HOST: "localhost",
  DB_PORT: "5432",
  DB_USER: "postgres",
  DB_PASSWORD: "postgres",
  DB_NAME: "mini_bank_system",
  JWT_SECRET: "a".repeat(32),
  JWT_EXPIRES_IN: "30m",
  BCRYPT_SALT_ROUNDS: "10",
});

test("buildEnv preserves defaults for optional variables", () => {
  const env = buildEnv({
    DB_USER: "postgres",
    DB_PASSWORD: "postgres",
    DB_NAME: "mini_bank_system",
    JWT_SECRET: "a".repeat(32),
  });

  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.PORT, 3000);
  assert.equal(env.DB_HOST, "localhost");
  assert.equal(env.DB_PORT, 5432);
  assert.equal(env.JWT_EXPIRES_IN, "30m");
  assert.equal(env.BCRYPT_SALT_ROUNDS, 10);
  assert.deepEqual(env.CORS_ORIGINS, []);
});

test("buildEnv accepts DATABASE_URL without individual DB credentials", () => {
  const env = buildEnv({
    DATABASE_URL: "postgres://user:pass@localhost:5432/mini_bank_system",
    JWT_SECRET: "a".repeat(32),
  });

  assert.equal(
    env.DATABASE_URL,
    "postgres://user:pass@localhost:5432/mini_bank_system",
  );
  assert.equal(env.DB_USER, "");
  assert.equal(env.DB_PASSWORD, "");
  assert.equal(env.DB_NAME, "");
});

test("buildEnv rejects invalid PORT and DB_PORT values", () => {
  for (const value of ["0", "65536", "-1", "3000.5", "abc", " 1e3 "]) {
    assert.throws(
      () => buildEnv({ ...baseSource(), PORT: value }),
      /PORT/,
      `PORT=${value} should be rejected`,
    );
    assert.throws(
      () => buildEnv({ ...baseSource(), DB_PORT: value }),
      /DB_PORT/,
      `DB_PORT=${value} should be rejected`,
    );
  }

  assert.equal(buildEnv({ ...baseSource(), PORT: "1" }).PORT, 1);
  assert.equal(buildEnv({ ...baseSource(), PORT: "65535" }).PORT, 65535);
  assert.equal(buildEnv({ ...baseSource(), DB_PORT: "1" }).DB_PORT, 1);
  assert.equal(buildEnv({ ...baseSource(), DB_PORT: "65535" }).DB_PORT, 65535);
});

test("buildEnv validates BCRYPT_SALT_ROUNDS security minimum and bcrypt range", () => {
  for (const value of ["0", "4", "9", "32", "100", "10.5", "abc", "-10"]) {
    assert.throws(
      () => buildEnv({ ...baseSource(), BCRYPT_SALT_ROUNDS: value }),
      /BCRYPT_SALT_ROUNDS/,
      `BCRYPT_SALT_ROUNDS=${value} should be rejected`,
    );
  }

  assert.equal(
    buildEnv({ ...baseSource(), BCRYPT_SALT_ROUNDS: "10" })
      .BCRYPT_SALT_ROUNDS,
    10,
  );
  assert.equal(
    buildEnv({ ...baseSource(), BCRYPT_SALT_ROUNDS: "31" })
      .BCRYPT_SALT_ROUNDS,
    31,
  );
});

test("buildEnv validates NODE_ENV", () => {
  assert.throws(
    () => buildEnv({ ...baseSource(), NODE_ENV: "staging" }),
    /NODE_ENV/,
  );

  for (const nodeEnv of ["development", "test", "production"] as const) {
    const source = { ...baseSource(), NODE_ENV: nodeEnv };
    if (nodeEnv === "production") {
      source.CORS_ORIGINS = "https://app.example.com";
    }
    if (nodeEnv === "test") {
      source.DB_NAME = "mini_bank_system_test";
    }

    assert.equal(buildEnv(source).NODE_ENV, nodeEnv);
  }
});

test("buildEnv validates JWT_SECRET presence and length", () => {
  const { JWT_SECRET: _missing, ...withoutSecret } = baseSource();

  assert.throws(() => buildEnv(withoutSecret), /JWT_SECRET/);
  assert.throws(
    () => buildEnv({ ...baseSource(), JWT_SECRET: "short-secret" }),
    /JWT_SECRET/,
  );
  assert.throws(
    () => buildEnv({ ...baseSource(), JWT_SECRET: " ".repeat(64) }),
    /JWT_SECRET/,
  );

  const exactMinimum = "b".repeat(32);
  assert.equal(
    buildEnv({ ...baseSource(), JWT_SECRET: exactMinimum }).JWT_SECRET,
    exactMinimum,
  );
});

test("buildEnv validates JWT_EXPIRES_IN durations", () => {
  for (const value of ["abc", "0", "0m", "-5m", "30 m", "30M", "1.5h", ""]) {
    const source = { ...baseSource(), JWT_EXPIRES_IN: value };
    if (value === "") {
      assert.equal(buildEnv(source).JWT_EXPIRES_IN, "30m");
      continue;
    }

    assert.throws(
      () => buildEnv(source),
      /JWT_EXPIRES_IN/,
      `JWT_EXPIRES_IN=${value} should be rejected`,
    );
  }

  for (const value of ["15s", "30m", "12h", "1d", "2w", "1y"]) {
    assert.equal(
      buildEnv({ ...baseSource(), JWT_EXPIRES_IN: value }).JWT_EXPIRES_IN,
      value,
    );
  }
});

test("buildEnv requires an explicit CORS allowlist in production", () => {
  assert.throws(
    () => buildEnv({ ...baseSource(), NODE_ENV: "production" }),
    /CORS_ORIGINS/,
  );
  assert.throws(
    () =>
      buildEnv({
        ...baseSource(),
        NODE_ENV: "production",
        CORS_ORIGINS: "   ",
      }),
    /CORS_ORIGINS/,
  );
  assert.throws(
    () =>
      buildEnv({
        ...baseSource(),
        NODE_ENV: "production",
        CORS_ORIGINS: "*",
      }),
    /CORS_ORIGINS/,
  );

  const env = buildEnv({
    ...baseSource(),
    NODE_ENV: "production",
    CORS_ORIGINS: "https://app.example.com, https://admin.example.com/",
  });

  assert.deepEqual(env.CORS_ORIGINS, [
    "https://app.example.com",
    "https://admin.example.com",
  ]);
});

test("buildEnv normalizes and validates CORS_ORIGINS in non-production", () => {
  assert.deepEqual(
    buildEnv({ ...baseSource(), CORS_ORIGINS: "*" }).CORS_ORIGINS,
    ["*"],
  );
  assert.deepEqual(
    buildEnv({
      ...baseSource(),
      CORS_ORIGINS: "http://localhost:5173,https://app.example.com/",
    }).CORS_ORIGINS,
    ["http://localhost:5173", "https://app.example.com"],
  );

  for (const value of [
    "not-a-url",
    "ftp://example.com",
    "https://user:pass@example.com",
    "https://example.com/api",
    "https://example.com?source=x",
    "https://example.com#hash",
  ]) {
    assert.throws(
      () => buildEnv({ ...baseSource(), CORS_ORIGINS: value }),
      /CORS_ORIGINS/,
      `CORS_ORIGINS=${value} should be rejected`,
    );
  }
});
