import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";

import pool from "../src/config/database";
import { BadRequestError } from "../src/errors/bad-request-error";
import { ConflictError } from "../src/errors/conflict-error";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { InternalServerError } from "../src/errors/internal-server-error";
import {
  createDepositTransaction,
  createTransferTransaction,
  createWithdrawalTransaction,
} from "../src/repositories/transactions.repository";

const IDEMPOTENCY_KEY = "11111111-1111-4111-8111-111111111111";

interface QueryCall {
  source: "pool" | "client";
  text: string;
  params: unknown[] | undefined;
}

type ClientQueryHandler = (
  text: string,
  params?: unknown[],
) => Promise<{ rows: unknown[]; rowCount?: number }>;

type PoolQueryHandler = (
  text: string,
  params?: unknown[],
) => Promise<{ rows: unknown[]; rowCount?: number }>;

interface PoolHarness {
  calls: QueryCall[];
  events: string[];
  failedAttemptParams: () => unknown[] | undefined;
}

const withMockPool = async (
  clientHandler: ClientQueryHandler,
  poolHandler: PoolQueryHandler,
  run: (harness: PoolHarness) => Promise<void>,
): Promise<void> => {
  const originalConnect = pool.connect;
  const originalQuery = pool.query;
  const calls: QueryCall[] = [];
  const events: string[] = [];

  const fakeClient = {
    query: async (
      text: string,
      params?: unknown[],
    ): Promise<{ rows: unknown[]; rowCount?: number }> => {
      calls.push({ source: "client", text, params });
      if (text === "BEGIN" || text === "ROLLBACK" || text === "COMMIT") {
        events.push(`client:${text}`);
      }
      return clientHandler(text, params);
    },
    release: () => {
      events.push("client:release");
    },
  } as unknown as PoolClient;

  (
    pool as unknown as {
      connect: () => Promise<PoolClient>;
    }
  ).connect = async () => fakeClient;

  (
    pool as unknown as {
      query: (
        text: string,
        params?: unknown[],
      ) => Promise<{ rows: unknown[]; rowCount?: number }>;
    }
  ).query = async (text, params) => {
    calls.push({ source: "pool", text, params });
    if (text.includes("INSERT INTO failed_attempts")) {
      events.push("pool:failed_attempts");
    }
    return poolHandler(text, params);
  };

  try {
    await run({
      calls,
      events,
      failedAttemptParams: () =>
        calls.find(
          (call) =>
            call.source === "pool" &&
            call.text.includes("INSERT INTO failed_attempts"),
        )?.params,
    });
  } finally {
    (
      pool as unknown as {
        connect: typeof originalConnect;
      }
    ).connect = originalConnect;
    (pool as unknown as { query: typeof originalQuery }).query = originalQuery;
  }
};

const withdrawalClientHandler = (
  options: { balance?: string; bankAccountStatus?: string } = {},
): ClientQueryHandler => {
  return async (text) => {
    if (text === "BEGIN" || text === "ROLLBACK" || text === "COMMIT") {
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("FROM employees")) {
      return { rows: [{ employee_id: "20" }], rowCount: 1 };
    }

    if (text.includes("FROM transaction_types")) {
      return {
        rows: [{ transaction_type_id: "2", name: "WITHDRAWAL" }],
        rowCount: 1,
      };
    }

    if (text.includes("FROM transactions")) {
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("FROM fees")) {
      return { rows: [{ fee_amount: "0.00" }], rowCount: 1 };
    }

    if (text.includes("FROM ledger_accounts")) {
      return {
        rows: [
          { ledger_account_id: "100", account_code: "1000", is_active: true },
          { ledger_account_id: "200", account_code: "2000", is_active: true },
        ],
        rowCount: 2,
      };
    }

    if (
      text.includes("SELECT customer_id::text AS customer_id") &&
      text.includes("FROM bank_accounts") &&
      !text.includes("FOR UPDATE")
    ) {
      return { rows: [{ customer_id: "30" }], rowCount: 1 };
    }

    if (text.includes("FROM users") && text.includes("FOR SHARE")) {
      return {
        rows: [{ user_id: "30", status: "ACTIVE" }],
        rowCount: 1,
      };
    }

    if (text.includes("FROM bank_accounts") && text.includes("FOR UPDATE")) {
      return {
        rows: [
          {
            account_id: "10",
            customer_id: "30",
            balance: options.balance ?? "5.00",
            status: options.bankAccountStatus ?? "ACTIVE",
          },
        ],
        rowCount: 1,
      };
    }

    if (text.includes("FROM customers")) {
      return {
        rows: [{ approval_status: "APPROVED" }],
        rowCount: 1,
      };
    }

    throw new Error(`Unexpected client query in test: ${text}`);
  };
};

test("business failure rolls back and then records failed financial attempt in a separate pool query", async () => {
  await withMockPool(
    withdrawalClientHandler({ balance: "5.00" }),
    async (text) => {
      if (text.includes("INSERT INTO failed_attempts")) {
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected pool query in test: ${text}`);
    },
    async (harness) => {
      await assert.rejects(
        () =>
          createWithdrawalTransaction({
            accountId: "10",
            amountMinor: 1000n,
            description: "Failed withdrawal",
            idempotencyKey: IDEMPOTENCY_KEY,
            employeeUserId: "20",
            ipAddress: "203.0.113.5",
          }),
        (error: unknown) => {
          assert.ok(error instanceof ConflictError);
          assert.equal(error.message, "Insufficient balance");
          return true;
        },
      );

      const rollbackIndex = harness.events.indexOf("client:ROLLBACK");
      const releaseIndex = harness.events.indexOf("client:release");
      const failedInsertIndex = harness.events.indexOf("pool:failed_attempts");

      assert.notEqual(rollbackIndex, -1);
      assert.notEqual(releaseIndex, -1);
      assert.notEqual(failedInsertIndex, -1);
      assert.ok(rollbackIndex < failedInsertIndex);
      assert.ok(releaseIndex < failedInsertIndex);

      assert.deepEqual(harness.failedAttemptParams(), [
        "20",
        "10.00",
        "Insufficient balance",
        "203.0.113.5",
        "10",
        "WITHDRAWAL",
      ]);

      const writeQueries = harness.calls.filter((call) => {
        if (call.source === "pool" && call.text.includes("failed_attempts")) {
          return false;
        }
        return (
          call.text.includes("UPDATE bank_accounts") ||
          call.text.includes("INSERT INTO transactions") ||
          call.text.includes("INSERT INTO journal_entries") ||
          call.text.includes("INSERT INTO journal_entry_lines") ||
          call.text.includes("INSERT INTO audit_logs") ||
          call.text.includes("COMMIT")
        );
      });
      assert.deepEqual(writeQueries, []);
    },
  );
});

test("failed-attempt logging failure does not mask the original financial business error", async () => {
  await withMockPool(
    withdrawalClientHandler({ balance: "5.00" }),
    async (text) => {
      if (text.includes("INSERT INTO failed_attempts")) {
        throw new Error("simulated failed-attempt logging outage");
      }
      throw new Error(`Unexpected pool query in test: ${text}`);
    },
    async (harness) => {
      await assert.rejects(
        () =>
          createWithdrawalTransaction({
            accountId: "10",
            amountMinor: 1000n,
            description: null,
            idempotencyKey: IDEMPOTENCY_KEY,
            employeeUserId: "20",
            ipAddress: "203.0.113.6",
          }),
        (error: unknown) => {
          assert.ok(error instanceof ConflictError);
          assert.equal(error.message, "Insufficient balance");
          return true;
        },
      );

      assert.equal(
        harness.events.filter((event) => event === "pool:failed_attempts")
          .length,
        1,
      );
    },
  );
});

test("unexpected database errors are not recorded as business failures", async () => {
  await withMockPool(
    async (text) => {
      if (text === "BEGIN") {
        return { rows: [], rowCount: 0 };
      }
      if (text === "ROLLBACK") {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes("FROM employees")) {
        throw new Error("connection reset by peer");
      }
      throw new Error(`Unexpected client query in test: ${text}`);
    },
    async (text) => {
      throw new Error(`Unexpected pool query in test: ${text}`);
    },
    async (harness) => {
      await assert.rejects(
        () =>
          createWithdrawalTransaction({
            accountId: "10",
            amountMinor: 1000n,
            description: null,
            idempotencyKey: IDEMPOTENCY_KEY,
            employeeUserId: "20",
            ipAddress: "203.0.113.7",
          }),
        /connection reset by peer/,
      );

      assert.equal(
        harness.calls.some((call) =>
          call.text.includes("INSERT INTO failed_attempts"),
        ),
        false,
      );
    },
  );
});

test("internal server errors are not recorded as business failures", async () => {
  await withMockPool(
    async (text) => {
      if (text === "BEGIN" || text === "ROLLBACK") {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes("FROM employees")) {
        return { rows: [{ employee_id: "20" }], rowCount: 1 };
      }
      if (text.includes("FROM transaction_types")) {
        return { rows: [], rowCount: 0 };
      }
      throw new Error(`Unexpected client query in test: ${text}`);
    },
    async (text) => {
      throw new Error(`Unexpected pool query in test: ${text}`);
    },
    async (harness) => {
      await assert.rejects(
        () =>
          createWithdrawalTransaction({
            accountId: "10",
            amountMinor: 1000n,
            description: null,
            idempotencyKey: IDEMPOTENCY_KEY,
            employeeUserId: "20",
            ipAddress: "203.0.113.8",
          }),
        InternalServerError,
      );

      assert.equal(
        harness.calls.some((call) =>
          call.text.includes("INSERT INTO failed_attempts"),
        ),
        false,
      );
    },
  );
});

test("misconfigured deposit fee is not recorded as a customer business failure", async () => {
  await withMockPool(
    async (text) => {
      if (text === "BEGIN" || text === "ROLLBACK") {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes("FROM employees")) {
        return { rows: [{ employee_id: "20" }], rowCount: 1 };
      }
      if (text.includes("FROM transaction_types")) {
        return {
          rows: [{ transaction_type_id: "1", name: "DEPOSIT" }],
          rowCount: 1,
        };
      }
      if (text.includes("FROM transactions")) {
        return { rows: [], rowCount: 0 };
      }
      if (text.includes("FROM fees")) {
        return { rows: [{ fee_amount: "1.00" }], rowCount: 1 };
      }
      throw new Error(`Unexpected client query in test: ${text}`);
    },
    async (text) => {
      throw new Error(`Unexpected pool query in test: ${text}`);
    },
    async (harness) => {
      await assert.rejects(
        () =>
          createDepositTransaction({
            accountId: "10",
            amountMinor: 1000n,
            description: null,
            idempotencyKey: IDEMPOTENCY_KEY,
            employeeUserId: "20",
            ipAddress: "203.0.113.9",
          }),
        (error: unknown) => {
          assert.ok(error instanceof ConflictError);
          assert.equal(error.message, "Deposit fee must be zero");
          return true;
        },
      );

      assert.equal(
        harness.calls.some((call) =>
          call.text.includes("INSERT INTO failed_attempts"),
        ),
        false,
      );
    },
  );
});

const TRANSFER_IDEMPOTENCY_KEY =
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const transferInput = {
  sourceAccountId: "10",
  destinationAccountId: "20",
  requestedMinor: 10000n,
  amountMode: "RECIPIENT_AMOUNT" as const,
  description: null as string | null,
  idempotencyKey: TRANSFER_IDEMPOTENCY_KEY,
  customerUserId: "30",
  ipAddress: "203.0.113.5",
};

const matchingTransferFingerprint = {
  amount_mode: "RECIPIENT_AMOUNT",
  requested_amount: "100.00",
  source_account_id: "10",
  destination_account_id: "20",
  description: null,
};

const existingTransferRow = {
  transaction_id: "9001",
  transaction_type_id: "5",
  source_account_id: "10",
  destination_account_id: "20",
  initiated_by_user_id: "30",
  processed_by_employee_id: null,
  amount: "100.00",
  fee_amount: "0.00",
  status: "COMPLETED",
  reference_transaction_id: null,
  idempotency_key: TRANSFER_IDEMPOTENCY_KEY,
  description: null,
  created_at: new Date(),
  completed_at: new Date(),
};

const transferClientHandler = (
  options: {
    userStatus?: "ACTIVE" | "SUSPENDED";
    feeMissing?: boolean;
    limitMissing?: boolean;
    ledgerMissing?: boolean;
    existingTransaction?: boolean;
    fingerprintMatch?: boolean;
    balance?: string;
  } = {},
): ClientQueryHandler => {
  const {
    userStatus = "ACTIVE",
    feeMissing = false,
    limitMissing = false,
    ledgerMissing = false,
    existingTransaction = false,
    fingerprintMatch = true,
    balance = "1000.00",
  } = options;

  return async (text, params) => {
    if (text === "BEGIN" || text === "ROLLBACK" || text === "COMMIT") {
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("FROM users") && text.includes("FOR SHARE")) {
      return {
        rows: [{ user_id: "30", status: userStatus }],
        rowCount: 1,
      };
    }

    if (text.includes("FROM transaction_types")) {
      return {
        rows: [{ transaction_type_id: "5", name: "TRANSFER" }],
        rowCount: 1,
      };
    }

    if (
      text.includes("FROM transactions") &&
      text.includes("idempotency_key")
    ) {
      if (existingTransaction) {
        return { rows: [existingTransferRow], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }

    if (text.includes("FROM audit_logs") && text.includes("TRANSFER_COMPLETED")) {
      const fingerprint = fingerprintMatch
        ? matchingTransferFingerprint
        : { ...matchingTransferFingerprint, requested_amount: "200.00" };
      return { rows: [{ details: fingerprint }], rowCount: 1 };
    }

    if (text.includes("FROM fees")) {
      if (feeMissing) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [{ fee_amount: "0.00" }], rowCount: 1 };
    }

    if (text.includes("FROM transaction_limits")) {
      if (limitMissing) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [{ daily_limit: "5000.00" }], rowCount: 1 };
    }

    if (text.includes("FROM ledger_accounts")) {
      if (ledgerMissing) {
        return { rows: [], rowCount: 0 };
      }
      return {
        rows: [
          { ledger_account_id: "200", account_code: "2000", is_active: true },
        ],
        rowCount: 1,
      };
    }

    if (text.includes("FROM bank_accounts") && text.includes("FOR UPDATE")) {
      return {
        rows: [
          {
            account_id: params?.[0],
            customer_id: "30",
            balance,
            status: "ACTIVE",
          },
        ],
        rowCount: 1,
      };
    }

    if (text.includes("FROM customers")) {
      return { rows: [{ approval_status: "APPROVED" }], rowCount: 1 };
    }

    if (text.includes("COALESCE(SUM(amount + fee_amount")) {
      return { rows: [{ total: "0" }], rowCount: 1 };
    }

    throw new Error(`Unexpected client query in transfer test: ${text}`);
  };
};

const assertRejectedSuspendedTransferRollsBack = async (
  harness: PoolHarness,
): Promise<void> => {
  const rollbackIndex = harness.events.indexOf("client:ROLLBACK");
  const releaseIndex = harness.events.indexOf("client:release");
  const failedInsertIndex = harness.events.indexOf("pool:failed_attempts");

  assert.notEqual(rollbackIndex, -1);
  assert.notEqual(releaseIndex, -1);
  assert.notEqual(failedInsertIndex, -1);
  assert.ok(rollbackIndex < failedInsertIndex);
  assert.ok(releaseIndex < failedInsertIndex);

  const writeQueries = harness.calls.filter((call) => {
    if (call.source === "pool" && call.text.includes("failed_attempts")) {
      return false;
    }
    return (
      call.text.includes("UPDATE bank_accounts") ||
      call.text.includes("INSERT INTO transactions") ||
      call.text.includes("INSERT INTO journal_entries") ||
      call.text.includes("INSERT INTO journal_entry_lines") ||
      call.text.includes("INSERT INTO audit_logs") ||
      call.text.includes("COMMIT")
    );
  });
  assert.deepEqual(writeQueries, []);
};

test(
  "unit: suspended transfer returns 403 when TRANSFER fee configuration is missing",
  async () => {
    await withMockPool(
      transferClientHandler({ userStatus: "SUSPENDED", feeMissing: true }),
      async (text) => {
        if (text.includes("INSERT INTO failed_attempts")) {
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected pool query in test: ${text}`);
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          (error: unknown) => {
            assert.ok(error instanceof ForbiddenError);
            assert.equal(error.statusCode, 403);
            assert.equal(error.message, "Account is suspended");
            return true;
          },
        );

        await assertRejectedSuspendedTransferRollsBack(harness);
      },
    );
  },
);

test(
  "unit: suspended transfer returns 403 when daily transfer limit configuration is missing",
  async () => {
    await withMockPool(
      transferClientHandler({ userStatus: "SUSPENDED", limitMissing: true }),
      async (text) => {
        if (text.includes("INSERT INTO failed_attempts")) {
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected pool query in test: ${text}`);
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          (error: unknown) => {
            assert.ok(error instanceof ForbiddenError);
            assert.equal(error.statusCode, 403);
            assert.equal(error.message, "Account is suspended");
            return true;
          },
        );

        await assertRejectedSuspendedTransferRollsBack(harness);
      },
    );
  },
);

test(
  "unit: suspended transfer returns 403 when required ledger accounts are missing or inactive",
  async () => {
    await withMockPool(
      transferClientHandler({ userStatus: "SUSPENDED", ledgerMissing: true }),
      async (text) => {
        if (text.includes("INSERT INTO failed_attempts")) {
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected pool query in test: ${text}`);
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          (error: unknown) => {
            assert.ok(error instanceof ForbiddenError);
            assert.equal(error.statusCode, 403);
            assert.equal(error.message, "Account is suspended");
            return true;
          },
        );

        await assertRejectedSuspendedTransferRollsBack(harness);
      },
    );
  },
);

test(
  "unit: suspended transfer returns 403 when configuration is complete",
  async () => {
    await withMockPool(
      transferClientHandler({ userStatus: "SUSPENDED" }),
      async (text) => {
        if (text.includes("INSERT INTO failed_attempts")) {
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected pool query in test: ${text}`);
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          (error: unknown) => {
            assert.ok(error instanceof ForbiddenError);
            assert.equal(error.statusCode, 403);
            assert.equal(error.message, "Account is suspended");
            return true;
          },
        );

        await assertRejectedSuspendedTransferRollsBack(harness);
      },
    );
  },
);

test(
  "unit: active transfer returns 500 when TRANSFER fee configuration is missing",
  async () => {
    await withMockPool(
      transferClientHandler({ userStatus: "ACTIVE", feeMissing: true }),
      async () => {
        throw new Error("Unexpected pool query in test");
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          InternalServerError,
        );

        assert.equal(
          harness.events.includes("pool:failed_attempts"),
          false,
          "Internal 500 errors must not be logged as failed financial attempts",
        );

        const rollbackIndex = harness.events.indexOf("client:ROLLBACK");
        const releaseIndex = harness.events.indexOf("client:release");
        assert.notEqual(rollbackIndex, -1);
        assert.notEqual(releaseIndex, -1);

        const writeQueries = harness.calls.filter((call) => {
          if (call.source === "pool" && call.text.includes("failed_attempts")) {
            return false;
          }
          return (
            call.text.includes("UPDATE bank_accounts") ||
            call.text.includes("INSERT INTO transactions") ||
            call.text.includes("INSERT INTO journal_entries") ||
            call.text.includes("INSERT INTO journal_entry_lines") ||
            call.text.includes("INSERT INTO audit_logs") ||
            call.text.includes("COMMIT")
          );
        });
        assert.deepEqual(writeQueries, []);
      },
    );
  },
);

test(
  "unit: suspended transfer with an existing matching idempotency key returns 403, not replay success",
  async () => {
    await withMockPool(
      transferClientHandler({
        userStatus: "SUSPENDED",
        existingTransaction: true,
        fingerprintMatch: true,
      }),
      async (text) => {
        if (text.includes("INSERT INTO failed_attempts")) {
          return { rows: [], rowCount: 1 };
        }
        throw new Error(`Unexpected pool query in test: ${text}`);
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          (error: unknown) => {
            assert.ok(error instanceof ForbiddenError);
            assert.equal(error.statusCode, 403);
            assert.equal(error.message, "Account is suspended");
            return true;
          },
        );

        assert.equal(
          harness.events.indexOf("client:COMMIT"),
          -1,
          "suspended customer must not reach the idempotency replay commit",
        );

        await assertRejectedSuspendedTransferRollsBack(harness);
      },
    );
  },
);

test(
  "unit: active customer replays a matching idempotent transfer successfully",
  async () => {
    await withMockPool(
      transferClientHandler({
        userStatus: "ACTIVE",
        existingTransaction: true,
        fingerprintMatch: true,
      }),
      async () => {
        throw new Error("Unexpected pool query in test");
      },
      async (harness) => {
        const result = await createTransferTransaction(transferInput);

        assert.equal(result.replayed, true);
        assert.equal(result.transaction.transaction_id, "9001");

        assert.notEqual(
          harness.events.indexOf("client:COMMIT"),
          -1,
          "replay path must commit",
        );
        assert.equal(
          harness.events.indexOf("client:ROLLBACK"),
          -1,
          "replay path must not roll back",
        );

        assert.equal(
          harness.calls.some((call) =>
            call.text.includes("INSERT INTO failed_attempts"),
          ),
          false,
        );
      },
    );
  },
);

test(
  "unit: active customer with same idempotency key but different fingerprint receives 409 conflict",
  async () => {
    await withMockPool(
      transferClientHandler({
        userStatus: "ACTIVE",
        existingTransaction: true,
        fingerprintMatch: false,
      }),
      async () => {
        throw new Error("Unexpected pool query in test");
      },
      async (harness) => {
        await assert.rejects(
          () => createTransferTransaction(transferInput),
          (error: unknown) => {
            assert.ok(error instanceof ConflictError);
            assert.equal(error.statusCode, 409);
            assert.equal(
              error.message,
              "Idempotency key already used with a different request",
            );
            return true;
          },
        );

        assert.equal(
          harness.events.indexOf("client:COMMIT"),
          -1,
          "conflict path must not commit",
        );
        assert.notEqual(
          harness.events.indexOf("client:ROLLBACK"),
          -1,
          "conflict path rolls back the transaction",
        );
      },
    );
  },
);
