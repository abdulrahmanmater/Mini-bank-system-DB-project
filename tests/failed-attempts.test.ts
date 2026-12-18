import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";

import pool from "../src/config/database";
import { UserRole } from "../src/constants/status";
import { authorize } from "../src/middlewares/authorize.middleware";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { UnauthorizedError } from "../src/errors/unauthorized-error";
import { listFailedAttempts } from "../src/repositories/failed-attempts.repository";
import { listFailedAttempts as listFailedAttemptsService } from "../src/services/failed-attempts.service";
import { listFailedAttemptsHandler } from "../src/controllers/failed-attempts.controller";
import { listFailedAttemptsSchema } from "../src/validators/failed-attempts.validator";

interface QueryCall {
  text: string;
  params: unknown[] | undefined;
}

type ResponseQueue = Array<{ rows: unknown[]; rowCount?: number }>;

const withPoolQuery = async (
  responses: ResponseQueue,
  run: (calls: QueryCall[]) => Promise<void>,
): Promise<void> => {
  const originalQuery = pool.query;
  const calls: QueryCall[] = [];
  let callIndex = 0;

  (
    pool as unknown as {
      query: (
        text: string,
        params?: unknown[],
      ) => Promise<{ rows: unknown[]; rowCount?: number }>;
    }
  ).query = async (text, params) => {
    calls.push({ text, params });
    const response = responses[callIndex] ?? { rows: [], rowCount: 0 };
    callIndex += 1;
    return response;
  };

  try {
    await run(calls);
  } finally {
    (pool as unknown as { query: typeof originalQuery }).query = originalQuery;
  }
};

const mockRes = () => {
  const res: any = {};
  let statusCode = 0;
  res.status = (code: number) => {
    statusCode = code;
    return res;
  };
  res.json = (body: unknown) => {
    res.body = body;
    return res;
  };
  return { res, statusCode: () => statusCode };
};

const fixedDate = new Date("2026-12-18T10:00:00Z");

const listResponses = [
  { rows: [{ total_items: 2 }] },
  {
    rows: [
      {
        failed_attempt_id: "1",
        user_id: null,
        user_name: null,
        user_email: null,
        attempt_type: "LOGIN",
        transaction_type: null,
        account_id: null,
        attempted_amount: null,
        failure_reason: "Invalid email or password",
        ip_address: "192.0.2.10",
        created_at: fixedDate,
      },
      {
        failed_attempt_id: "2",
        user_id: "50",
        user_name: "Jane Doe",
        user_email: "jane@example.com",
        attempt_type: "FINANCIAL_TRANSACTION",
        transaction_type: "WITHDRAWAL",
        account_id: "200",
        attempted_amount: "500.00",
        failure_reason: "Insufficient balance",
        ip_address: null,
        created_at: fixedDate,
      },
    ],
  },
];

test("repository list: queries count then items with no parameters when filters are absent", async () => {
  await withPoolQuery(listResponses, async (calls) => {
    const { items, totalItems } = await listFailedAttempts({
      attemptType: null,
      userId: null,
      transactionType: null,
      accountId: null,
      from: null,
      to: null,
      limit: 20,
      offset: 0,
      order: "desc",
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].params.length, 6);
    assert.equal(calls[0].params[0], null);
    assert.equal(calls[0].params[1], null);
    assert.equal(calls[0].params[2], null);
    assert.equal(calls[0].params[3], null);
    assert.equal(calls[0].params[4], null);
    assert.equal(calls[0].params[5], null);
    assert.ok(calls[0].text.includes("COUNT(*)"));
    assert.equal(totalItems, 2);

    assert.ok(calls[1].text.includes("FROM failed_attempts AS fa"));
    assert.ok(calls[1].text.includes("LEFT JOIN users AS u"));
    assert.ok(calls[1].text.includes("LEFT JOIN transaction_types AS tt"));
    assert.ok(calls[1].text.includes("LIMIT $8 OFFSET $9"));
    assert.equal(calls[1].params[6], "desc");
    assert.equal(calls[1].params[7], 20);
    assert.equal(calls[1].params[8], 0);

    assert.equal(items.length, 2);

    // LOGIN record with NULL user id
    assert.equal(items[0].failed_attempt_id, "1");
    assert.equal(typeof items[0].failed_attempt_id, "string");
    assert.equal(items[0].user_id, null);
    assert.equal(items[0].user_name, null);
    assert.equal(items[0].user_email, null);
    assert.equal(items[0].attempt_type, "LOGIN");
    assert.equal(items[0].transaction_type, null);
    assert.equal(items[0].account_id, null);
    assert.equal(items[0].attempted_amount, null);
    assert.equal(items[0].failure_reason, "Invalid email or password");
    assert.equal(items[0].ip_address, "192.0.2.10");
    assert.equal(items[0].created_at.getTime(), fixedDate.getTime());

    // FINANCIAL_TRANSACTION record
    assert.equal(items[1].failed_attempt_id, "2");
    assert.equal(items[1].user_id, "50");
    assert.equal(items[1].user_name, "Jane Doe");
    assert.equal(items[1].user_email, "jane@example.com");
    assert.equal(items[1].attempt_type, "FINANCIAL_TRANSACTION");
    assert.equal(items[1].transaction_type, "WITHDRAWAL");
    assert.equal(items[1].account_id, "200");
    assert.equal(items[1].attempted_amount, "500.00");
    assert.equal(items[1].failure_reason, "Insufficient balance");
    assert.equal(items[1].ip_address, null);

    assert.equal(typeof items[1].attempted_amount, "string");
    assert.notEqual(typeof items[1].attempted_amount, "number");
    assert.equal(typeof items[1].failed_attempt_id, "string");
    assert.equal(typeof items[1].user_id, "string");

    // Nullable values preserved as null
    assert.equal(items[0].user_id, null);
    assert.equal(items[0].account_id, null);
    assert.equal(items[0].attempted_amount, null);
    assert.equal(items[0].transaction_type, null);
  });
});

test("repository list: applies all filters and combined filters", async () => {
  await withPoolQuery(listResponses, async (calls) => {
    await listFailedAttempts({
      attemptType: "LOGIN",
      userId: "50",
      transactionType: "WITHDRAWAL",
      accountId: "200",
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-31T23:59:59Z",
      limit: 10,
      offset: 0,
      order: "asc",
    });

    assert.equal(calls[1].params[0], "LOGIN");
    assert.equal(calls[1].params[1], "50");
    assert.equal(calls[1].params[2], "WITHDRAWAL");
    assert.equal(calls[1].params[3], "200");
    assert.equal(calls[1].params[4], "2026-12-01T00:00:00Z");
    assert.equal(calls[1].params[5], "2026-12-31T23:59:59Z");
    assert.equal(calls[1].params[6], "asc");
    assert.equal(calls[1].params[7], 10);
    assert.equal(calls[1].params[8], 0);
    assert.ok(calls[1].text.includes("ORDER BY"));
  });
});

test("repository list: empty results return zero items and zero total", async () => {
  await withPoolQuery(
    [{ rows: [{ total_items: 0 }] }, { rows: [] }],
    async () => {
      const { items, totalItems } = await listFailedAttempts({
        attemptType: null,
        userId: null,
        transactionType: null,
        accountId: null,
        from: null,
        to: null,
        limit: 20,
        offset: 0,
        order: "desc",
      });

      assert.equal(totalItems, 0);
      assert.equal(items.length, 0);
    },
  );
});

test("listFailedAttemptsSchema: accepts a valid filtered query", () => {
  const result = listFailedAttemptsSchema.safeParse({
    query: {
      attempt_type: "FINANCIAL_TRANSACTION",
      user_id: "50",
      transaction_type: "TRANSFER",
      account_id: "200",
      from: "2026-12-01T00:00:00Z",
      to: "2026-12-31T23:59:59Z",
      page: 2,
      page_size: 50,
      order: "asc",
    },
  });

  assert.equal(result.success, true);
});

test("listFailedAttemptsSchema: rejects invalid order and requires positive BIGINT ids", () => {
  const badOrder = listFailedAttemptsSchema.safeParse({
    query: { order: "invalid" as any },
  });
  assert.equal(badOrder.success, false);

  const badUser = listFailedAttemptsSchema.safeParse({
    query: { user_id: "abc" },
  });
  assert.equal(badUser.success, false);

  const badAccount = listFailedAttemptsSchema.safeParse({
    query: { account_id: "0" },
  });
  assert.equal(badAccount.success, false);

  const fromAfterTo = listFailedAttemptsSchema.safeParse({
    query: { from: "2026-12-31T00:00:00Z", to: "2026-12-01T00:00:00Z" },
  });
  assert.equal(fromAfterTo.success, false);
});

test("service list: returns items under data with pagination envelope", async () => {
  await withPoolQuery(listResponses, async () => {
    const result = await listFailedAttemptsService({
      attempt_type: null,
      user_id: null,
      transaction_type: null,
      account_id: null,
      from: null,
      to: null,
      page: 1,
      page_size: 20,
      order: "desc",
    });

    assert.equal(result.items.length, 2);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.page_size, 20);
    assert.equal(result.pagination.total_items, 2);
    assert.equal(result.pagination.total_pages, 1);
    assert.equal(result.items[0].failed_attempt_id, "1");
    assert.equal(result.items[1].attempted_amount, "500.00");
    assert.equal(typeof result.items[1].attempted_amount, "string");
  });
});

test("controller list: responds 200 with success envelope and pagination", async () => {
  await withPoolQuery(listResponses, async () => {
    const { res, statusCode } = mockRes();
    const req = {
      validated: {
        query: {
          attempt_type: null,
          user_id: null,
          transaction_type: null,
          account_id: null,
          from: null,
          to: null,
          page: 1,
          page_size: 20,
          order: "desc",
        },
      },
    } as any;

    await listFailedAttemptsHandler(req, res);

    assert.equal(statusCode(), 200);
    assert.equal(res.body.status, "success");
    assert.equal(res.body.data.items.length, 2);
    assert.equal(res.body.data.pagination.total_items, 2);
    assert.equal(res.body.data.items[0].attempt_type, "LOGIN");
    assert.equal(res.body.data.items[0].user_id, null);
    assert.equal(res.body.data.items[0].failure_reason, "Invalid email or password");
    assert.equal(typeof res.body.data.items[1].attempted_amount, "string");
  });
});

const runAuthorize = (role: UserRole | undefined): Promise<void> =>
  new Promise((resolve, reject) => {
    const req = { user: role === undefined ? undefined : { role } } as any;
    const res = {} as any;
    authorize(UserRole.ADMIN)(req, res, (err?: unknown) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });

test("authorize: allows ADMIN for failed attempts", async () => {
  await runAuthorize(UserRole.ADMIN);
});

test("authorize: forbids CUSTOMER for failed attempts", async () => {
  await assert.rejects(runAuthorize(UserRole.CUSTOMER), ForbiddenError);
});

test("authorize: forbids EMPLOYEE for failed attempts", async () => {
  await assert.rejects(runAuthorize(UserRole.EMPLOYEE), ForbiddenError);
});

test("authorize: rejects unauthenticated requests for failed attempts", async () => {
  await assert.rejects(runAuthorize(undefined), UnauthorizedError);
});
