import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";

import pool from "../src/config/database";
import { UserRole } from "../src/constants/status";
import { authorize } from "../src/middlewares/authorize.middleware";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { UnauthorizedError } from "../src/errors/unauthorized-error";
import { listFees } from "../src/repositories/fees.repository";
import { listFees as listFeesService } from "../src/services/fees.service";
import { listFeesHandler } from "../src/controllers/fees.controller";
import { listFeesSchema } from "../src/validators/fees.validator";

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

test("repository: joins fees to transaction types, uses no parameters, and returns decimal-string fees", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        {
          fee_id: "1",
          transaction_type_id: "1",
          transaction_type: "DEPOSIT",
          fee_amount: "0.00",
        },
        {
          fee_id: "2",
          transaction_type_id: "2",
          transaction_type: "WITHDRAWAL",
          fee_amount: "10.00",
        },
      ],
    }),
    async (calls) => {
      const rows = await listFees();

      assert.equal(calls.length, 1);
      assert.equal(calls[0].params, undefined);
      assert.ok(calls[0].text.includes("FROM fees AS f"));
      assert.ok(calls[0].text.includes("JOIN transaction_types AS t"));
      assert.ok(calls[0].text.includes("ORDER BY t.transaction_type_id"));

      assert.equal(rows.length, 2);

      assert.equal(typeof rows[0].fee_id, "string");
      assert.equal(typeof rows[0].transaction_type_id, "string");
      assert.equal(typeof rows[0].fee_amount, "string");
      assert.equal(rows[0].fee_amount, "0.00");
      assert.equal(rows[0].transaction_type, "DEPOSIT");

      assert.equal(typeof rows[1].fee_amount, "string");
      assert.equal(rows[1].fee_amount, "10.00");
      assert.equal(rows[1].transaction_type, "WITHDRAWAL");

      assert.notEqual(typeof rows[0].fee_amount, "number");
      assert.notEqual(typeof rows[1].fee_amount, "number");
    },
  );
});

test("listFeesSchema: accepts an empty request", () => {
  const result = listFeesSchema.safeParse({});

  assert.equal(result.success, true);
});

test("service: returns fees under the data envelope key", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        { fee_id: "1", transaction_type_id: "1", transaction_type: "DEPOSIT", fee_amount: "0.00" },
      ],
    }),
    async () => {
      const result = await listFeesService();

      assert.equal(result.fees.length, 1);
      assert.equal(result.fees[0].fee_amount, "0.00");
      assert.equal(typeof result.fees[0].fee_amount, "string");
    },
  );
});

test("controller: responds with 200 and the success envelope", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        { fee_id: "2", transaction_type_id: "2", transaction_type: "WITHDRAWAL", fee_amount: "10.00" },
      ],
    }),
    async () => {
      const { res, statusCode } = mockRes();
      const req = {} as any;

      await listFeesHandler(req, res);

      assert.equal(statusCode(), 200);
      assert.equal(res.body.status, "success");
      assert.equal(res.body.data.fees.length, 1);
      assert.equal(res.body.data.fees[0].fee_amount, "10.00");
      assert.equal(typeof res.body.data.fees[0].fee_amount, "string");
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

test("authorize: allows CUSTOMER for fees", async () => {
  await runAuthorize(UserRole.CUSTOMER);
});

test("authorize: allows EMPLOYEE for fees", async () => {
  await runAuthorize(UserRole.EMPLOYEE);
});

test("authorize: allows ADMIN for fees", async () => {
  await runAuthorize(UserRole.ADMIN);
});

test("authorize: rejects unauthenticated requests for fees", async () => {
  await assert.rejects(runAuthorize(undefined), UnauthorizedError);
});
