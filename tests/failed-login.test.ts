import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";

import pool from "../src/config/database";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { UnauthorizedError } from "../src/errors/unauthorized-error";
import { login } from "../src/services/auth.service";

interface QueryCall {
  text: string;
  params: unknown[] | undefined;
}

type QueryHandler = (
  text: string,
  params?: unknown[],
) => Promise<{ rows: unknown[]; rowCount?: number }>;

const withPoolQuery = async (
  handler: QueryHandler,
  run: (calls: QueryCall[]) => Promise<void>,
): Promise<void> => {
  const originalQuery = pool.query;
  const calls: QueryCall[] = [];

  (
    pool as unknown as {
      query: (
        text: string,
        params?: unknown[],
      ) => Promise<{ rows: unknown[]; rowCount?: number }>;
    }
  ).query = async (text, params) => {
    calls.push({ text, params });
    return handler(text, params);
  };

  try {
    await run(calls);
  } finally {
    (pool as unknown as { query: typeof originalQuery }).query = originalQuery;
  }
};

const failedAttemptCalls = (calls: QueryCall[]): QueryCall[] => {
  return calls.filter((call) => call.text.includes("INSERT INTO failed_attempts"));
};

const activeUserRow = (passwordHash: string) => ({
  id: "42",
  full_name: "Test Customer",
  email: "customer@example.com",
  role: "CUSTOMER",
  status: "ACTIVE",
  password_hash: passwordHash,
  approval_status: "APPROVED",
});

test("unknown email login records a safe failed attempt with null user_id", async () => {
  let insertParams: unknown[] | undefined;

  await withPoolQuery(
    async (text, params) => {
      if (text.includes("INSERT INTO failed_attempts")) {
        insertParams = params;
        return { rows: [], rowCount: 1 };
      }

      if (text.includes("FROM users AS u")) {
        return { rows: [], rowCount: 0 };
      }

      throw new Error(`Unexpected query in test: ${text}`);
    },
    async (calls) => {
      await assert.rejects(
        () =>
          login(
            {
              email: "missing@example.com",
              password: "Password123",
            },
            "203.0.113.10",
          ),
        (error: unknown) => {
          assert.ok(error instanceof UnauthorizedError);
          assert.equal(error.message, "Invalid email or password");
          return true;
        },
      );

      const inserts = failedAttemptCalls(calls);
      assert.equal(inserts.length, 1);
      assert.equal(inserts[0]?.text.includes("'LOGIN'::attempt_type"), true);
    },
  );

  assert.ok(insertParams);
  assert.deepEqual(insertParams, [
    null,
    "Invalid email or password",
    "203.0.113.10",
  ]);
  const serialized = JSON.stringify(insertParams);
  assert.equal(serialized.includes("Password123"), false);
  assert.equal(serialized.includes("missing@example.com"), false);
});

test("wrong password login records user_id and safe reason without secrets", async () => {
  const passwordHash = bcrypt.hashSync("CorrectPassword123", 4);
  let insertParams: unknown[] | undefined;

  await withPoolQuery(
    async (text, params) => {
      if (text.includes("FROM users AS u")) {
        return { rows: [activeUserRow(passwordHash)], rowCount: 1 };
      }

      if (text.includes("INSERT INTO failed_attempts")) {
        insertParams = params;
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unexpected query in test: ${text}`);
    },
    async (calls) => {
      await assert.rejects(
        () =>
          login(
            {
              email: "customer@example.com",
              password: "WrongPassword123",
            },
            "198.51.100.7",
          ),
        (error: unknown) => {
          assert.ok(error instanceof UnauthorizedError);
          assert.equal(error.message, "Invalid email or password");
          return true;
        },
      );

      assert.equal(failedAttemptCalls(calls).length, 1);
      assert.equal(
        calls.some((call) => call.text.includes("INSERT INTO sessions")),
        false,
      );
    },
  );

  assert.ok(insertParams);
  assert.deepEqual(insertParams, [
    "42",
    "Invalid email or password",
    "198.51.100.7",
  ]);

  const serialized = JSON.stringify(insertParams);
  for (const secret of [
    "WrongPassword123",
    "CorrectPassword123",
    passwordHash,
    "customer@example.com",
  ]) {
    assert.equal(
      serialized.includes(secret),
      false,
      `failed_attempts params must not contain ${secret}`,
    );
  }
});

test("invalid IP input is normalized to null before failed-attempt insert", async () => {
  let insertParams: unknown[] | undefined;

  await withPoolQuery(
    async (text, params) => {
      if (text.includes("FROM users AS u")) {
        return { rows: [], rowCount: 0 };
      }

      if (text.includes("INSERT INTO failed_attempts")) {
        insertParams = params;
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unexpected query in test: ${text}`);
    },
    async () => {
      await assert.rejects(
        () =>
          login(
            { email: "missing@example.com", password: "Password123" },
            "not-a-valid-ip",
          ),
        UnauthorizedError,
      );
    },
  );

  assert.ok(insertParams);
  assert.equal(insertParams[2], null);
});

test("failed-attempt logging errors never mask the original authentication error", async () => {
  await withPoolQuery(
    async (text) => {
      if (text.includes("FROM users AS u")) {
        return { rows: [], rowCount: 0 };
      }

      if (text.includes("INSERT INTO failed_attempts")) {
        throw new Error("simulated failure logging outage");
      }

      throw new Error(`Unexpected query in test: ${text}`);
    },
    async (calls) => {
      await assert.rejects(
        () =>
          login(
            { email: "missing@example.com", password: "Password123" },
            "203.0.113.11",
          ),
        (error: unknown) => {
          assert.ok(error instanceof UnauthorizedError);
          assert.equal(error.message, "Invalid email or password");
          return true;
        },
      );
      assert.equal(failedAttemptCalls(calls).length, 1);
    },
  );
});

test("suspended user with valid credentials gets 403 and is not logged as invalid credentials", async () => {
  const passwordHash = bcrypt.hashSync("CorrectPassword123", 4);

  await withPoolQuery(
    async (text) => {
      if (text.includes("FROM users AS u")) {
        return {
          rows: [{ ...activeUserRow(passwordHash), status: "SUSPENDED" }],
          rowCount: 1,
        };
      }

      throw new Error(`Unexpected query in test: ${text}`);
    },
    async (calls) => {
      await assert.rejects(
        () =>
          login(
            {
              email: "customer@example.com",
              password: "CorrectPassword123",
            },
            "203.0.113.12",
          ),
        (error: unknown) => {
          assert.ok(error instanceof ForbiddenError);
          assert.equal(error.message, "Account is suspended");
          return true;
        },
      );
      assert.equal(failedAttemptCalls(calls).length, 0);
    },
  );
});

test("successful login creates session without failed-attempt row or password leakage", async () => {
  const passwordHash = bcrypt.hashSync("CorrectPassword123", 4);

  await withPoolQuery(
    async (text) => {
      if (text.includes("FROM users AS u")) {
        return { rows: [activeUserRow(passwordHash)], rowCount: 1 };
      }

      if (text.includes("INSERT INTO sessions")) {
        return { rows: [], rowCount: 1 };
      }

      throw new Error(`Unexpected query in test: ${text}`);
    },
    async (calls) => {
      const result = await login(
        {
          email: "customer@example.com",
          password: "CorrectPassword123",
        },
        "203.0.113.13",
      );

      assert.equal(result.token_type, "Bearer");
      assert.ok(result.access_token.length > 0);
      assert.equal(result.user.user_id, "42");
      assert.equal(
        "password_hash" in (result.user as Record<string, unknown>),
        false,
      );
      assert.equal(
        JSON.stringify(result).includes(passwordHash),
        false,
      );
      assert.equal(failedAttemptCalls(calls).length, 0);
      assert.equal(
        calls.filter((call) => call.text.includes("INSERT INTO sessions"))
          .length,
        1,
      );
    },
  );
});
