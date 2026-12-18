import "./helpers/test-env";

import test from "node:test";
import assert from "node:assert/strict";

import pool from "../src/config/database";
import { UserRole } from "../src/constants/status";
import { authorize } from "../src/middlewares/authorize.middleware";
import { ForbiddenError } from "../src/errors/forbidden-error";
import { UnauthorizedError } from "../src/errors/unauthorized-error";
import { listAccountTypes } from "../src/repositories/account-types.repository";
import { listAccountTypes as listAccountTypesService } from "../src/services/account-types.service";
import { listAccountTypesHandler } from "../src/controllers/account-types.controller";
import { listAccountTypesSchema } from "../src/validators/account-types.validator";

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

test("repository: queries account types without parameters and maps IDs to strings", async () => {
  await withPoolQuery(
    async () => ({
      rows: [
        { account_type_id: "1", name: "SAVINGS", description: "Savings bank account" },
        { account_type_id: "2", name: "CURRENT", description: null },
      ],
    }),
    async (calls) => {
      const rows = await listAccountTypes();

      assert.equal(calls.length, 1);
      assert.equal(calls[0].params, undefined);
      assert.ok(calls[0].text.includes("FROM account_types"));
      assert.ok(calls[0].text.includes("ORDER BY account_type_id"));

      assert.equal(rows.length, 2);
      assert.equal(typeof rows[0].account_type_id, "string");
      assert.equal(rows[0].account_type_id, "1");
      assert.equal(rows[0].name, "SAVINGS");
      assert.equal(rows[0].description, "Savings bank account");
      assert.equal(typeof rows[1].account_type_id, "string");
      assert.equal(rows[1].account_type_id, "2");
      assert.equal(rows[1].description, null);
    },
  );
});

test("listAccountTypesSchema: accepts an empty request", () => {
  const result = listAccountTypesSchema.safeParse({});

  assert.equal(result.success, true);
});

test("service: returns account types under the data envelope key", async () => {
  await withPoolQuery(
    async () => ({
      rows: [{ account_type_id: "1", name: "SAVINGS", description: null }],
    }),
    async () => {
      const result = await listAccountTypesService();

      assert.equal(result.account_types.length, 1);
      assert.equal(result.account_types[0].account_type_id, "1");
    },
  );
});

test("controller: responds with 200 and the success envelope", async () => {
  await withPoolQuery(
    async () => ({
      rows: [{ account_type_id: "1", name: "SAVINGS", description: null }],
    }),
    async () => {
      const { res, statusCode } = mockRes();
      const req = {} as any;

      await listAccountTypesHandler(req, res);

      assert.equal(statusCode(), 200);
      assert.equal(res.body.status, "success");
      assert.equal(res.body.data.account_types.length, 1);
      assert.equal(res.body.data.account_types[0].account_type_id, "1");
    },
  );
});

const runAuthorize = (role: UserRole | undefined): Promise<void> =>
  new Promise((resolve, reject) => {
    const req = { user: role === undefined ? undefined : { role } } as any;
    const res = {} as any;
    authorize(UserRole.EMPLOYEE)(req, res, (err?: unknown) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });

test("authorize: allows EMPLOYEE for account types", async () => {
  await runAuthorize(UserRole.EMPLOYEE);
});

test("authorize: forbids CUSTOMER for account types", async () => {
  await assert.rejects(runAuthorize(UserRole.CUSTOMER), ForbiddenError);
});

test("authorize: forbids ADMIN for account types", async () => {
  await assert.rejects(runAuthorize(UserRole.ADMIN), ForbiddenError);
});

test("authorize: rejects unauthenticated requests", async () => {
  await assert.rejects(runAuthorize(undefined), UnauthorizedError);
});
