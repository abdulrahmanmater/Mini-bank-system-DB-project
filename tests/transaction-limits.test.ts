import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";

import pool from "../src/config/database";
import { UserRole } from "../src/constants/status";
import { authorize } from "../src/middlewares/authorize.middleware";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { UnauthorizedError } from "../src/errors/unauthorized-error";
import { listTransactionLimits } from "../src/repositories/transaction-limits.repository";
import {
  listTransactionLimits as listTransactionLimitsService,
} from "../src/services/transaction-limits.service";
import { listTransactionLimitsHandler } from "../src/controllers/transaction-limits.controller";
import { listTransactionLimitsSchema } from "../src/validators/transaction-limits.validator";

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

test("repository: joins transaction limits to transaction types, uses no parameters, and returns decimal-string limits", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        {
          limit_id: "1",
          transaction_type_id: "3",
          transaction_type: "TRANSFER",
          daily_limit: "50000.00",
        },
      ],
    }),
    async (calls) => {
      const rows = await listTransactionLimits();

      assert.equal(calls.length, 1);
      assert.equal(calls[0].params, undefined);
      assert.ok(calls[0].text.includes("FROM transaction_limits AS l"));
      assert.ok(calls[0].text.includes("JOIN transaction_types AS t"));
      assert.ok(calls[0].text.includes("ORDER BY t.transaction_type_id"));

      assert.equal(rows.length, 1);

      assert.equal(typeof rows[0].limit_id, "string");
      assert.equal(typeof rows[0].transaction_type_id, "string");
      assert.equal(typeof rows[0].daily_limit, "string");
      assert.equal(rows[0].daily_limit, "50000.00");
      assert.equal(rows[0].transaction_type, "TRANSFER");

      assert.notEqual(typeof rows[0].daily_limit, "number");
    },
  );
});

test("listTransactionLimitsSchema: accepts an empty request", () => {
  const result = listTransactionLimitsSchema.safeParse({});

  assert.equal(result.success, true);
});

test("service: returns transaction limits under the data envelope key", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        { limit_id: "1", transaction_type_id: "3", transaction_type: "TRANSFER", daily_limit: "50000.00" },
      ],
    }),
    async () => {
      const result = await listTransactionLimitsService();

      assert.equal(result.transaction_limits.length, 1);
      assert.equal(result.transaction_limits[0].daily_limit, "50000.00");
      assert.equal(typeof result.transaction_limits[0].daily_limit, "string");
    },
  );
});

test("controller: responds with 200 and the success envelope", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        { limit_id: "1", transaction_type_id: "3", transaction_type: "TRANSFER", daily_limit: "50000.00" },
      ],
    }),
    async () => {
      const { res, statusCode } = mockRes();
      const req = {} as any;

      await listTransactionLimitsHandler(req, res);

      assert.equal(statusCode(), 200);
      assert.equal(res.body.status, "success");
      assert.equal(res.body.data.transaction_limits.length, 1);
      assert.equal(res.body.data.transaction_limits[0].daily_limit, "50000.00");
      assert.equal(typeof res.body.data.transaction_limits[0].daily_limit, "string");
    },
  );
});

const runAuthorize = (role: UserRole | undefined): Promise<void> =>
  new Promise((resolve, reject) => {
    const req = { user: role === undefined ? undefined : { role } } as any;
    const res = {} as any;
    authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN)(
      req,
      res,
      (err?: unknown) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      },
    );
  });

test("authorize: allows CUSTOMER for transaction limits", async () => {
  await runAuthorize(UserRole.CUSTOMER);
});

test("authorize: allows EMPLOYEE for transaction limits", async () => {
  await runAuthorize(UserRole.EMPLOYEE);
});

test("authorize: allows ADMIN for transaction limits", async () => {
  await runAuthorize(UserRole.ADMIN);
});

test("authorize: rejects unauthenticated requests for transaction limits", async () => {
  await assert.rejects(runAuthorize(undefined), UnauthorizedError);
});
