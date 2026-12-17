// Point the pg pool at the disposable test database BEFORE importing
// modules that create the pool.
process.env.NODE_ENV = "test";
process.env.DB_NAME = "mini_bank_system_test";

import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "crypto";
import { createServer } from "node:http";
import http from "node:http";
import { PoolClient } from "pg";

import pool from "../../src/config/database";
import app from "../../src/app";
import { createDeposit } from "../../src/services/transactions.service";
import { createWithdrawal } from "../../src/services/transactions.service";
import { createReversal } from "../../src/services/transactions.service";
import { hashPassword } from "../../src/utils/password";
import { generateAccessToken } from "../../src/utils/jwt";
import { hashAccessToken } from "../../src/utils/token-hash";

async function createEmployee(): Promise<string> {
  const passwordHash = await hashPassword("testpass123");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const userResult = await client.query<{ user_id: string }>(
      `
        INSERT INTO users (full_name, email, password_hash, phone, role, status)
        VALUES ($1, $2, $3, $4, 'EMPLOYEE', 'ACTIVE')
        RETURNING user_id::text AS user_id
      `,
      [`Stmt Test Employee`, `stmt-emp-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`],
    );
    const userId = userResult.rows[0].user_id;
    await client.query(
      `INSERT INTO employees (user_id, employee_number, job_title, hire_date)
       VALUES ($1::bigint, $2, $3, $4::date)`,
      [userId, `EMP-STMT-${randomUUID().slice(0, 8)}`, "Stmt Teller", "2026-01-01"],
    );
    await client.query("COMMIT");
    return userId;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function createAccountWithEmployee(
  customerUserId: string,
  employeeUserId: string,
): Promise<string> {
  await setFeesToZero(employeeUserId);
  const typeResult = await pool.query<{ account_type_id: string }>(
    `SELECT account_type_id::text AS account_type_id FROM account_types WHERE name = 'SAVINGS' LIMIT 1`,
  );
  const accountTypeId = typeResult.rows[0].account_type_id;
  const result = await pool.query<{ account_id: string }>(
    `
      INSERT INTO bank_accounts (account_number, customer_id, account_type_id, opened_by_employee_id, balance, status)
      VALUES ($1, $2::bigint, $3::bigint, $4::bigint, 0.00, 'ACTIVE')
      RETURNING account_id::text AS account_id
    `,
    [`STMT${Math.floor(Math.random() * 1000000000).toString().padStart(9, "0")}`, customerUserId, accountTypeId, employeeUserId],
  );

  // Establish opening balance via journal entry (backdated before typical test ranges)
  await createDeposit({
    destinationAccountId: result.rows[0].account_id,
    amount: "1000.00",
    description: "Opening balance",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `
      UPDATE journal_entries je
      SET entry_date = '2025-12-31T23:59:59Z'::timestamptz
      FROM transactions t
      INNER JOIN transaction_types tt ON tt.transaction_type_id = t.transaction_type_id
      WHERE je.transaction_id = t.transaction_id
        AND t.destination_account_id = $1::bigint
        AND tt.name = 'DEPOSIT'
        AND je.description = 'Opening balance'
    `,
    [result.rows[0].account_id],
  );

  return result.rows[0].account_id;
}

async function setFeesToZero(employeeUserId: string): Promise<void> {
  await pool.query(
    `
      INSERT INTO fees (transaction_type_id, fee_amount, updated_by_employee_id)
      SELECT transaction_type_id, 0.00, $1::bigint
      FROM transaction_types
      ON CONFLICT (transaction_type_id) DO UPDATE
      SET fee_amount = EXCLUDED.fee_amount, updated_by_employee_id = EXCLUDED.updated_by_employee_id
    `,
    [employeeUserId],
  );
}

async function createAuthenticatedUser(
  role: "EMPLOYEE" | "ADMIN" | "CUSTOMER",
  userStatus: "ACTIVE" | "SUSPENDED" = "ACTIVE",
  employeeUserId?: string,
): Promise<{ userId: string; token: string }> {
  const passwordHash = await hashPassword("testpass123");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userResult = await client.query<{ user_id: string }>(
      `
        INSERT INTO users (full_name, email, password_hash, phone, role, status)
        VALUES ($1, $2, $3, $4, $5::user_role, $6::user_status)
        RETURNING user_id::text AS user_id
      `,
      [`Stmt ${role}`, `stmt-${role.toLowerCase()}-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`, role, userStatus],
    );
    const userId = userResult.rows[0].user_id;

    if (role === "EMPLOYEE" || role === "ADMIN") {
      await client.query(
        `INSERT INTO employees (user_id, employee_number, job_title, hire_date)
         VALUES ($1::bigint, $2, $3, $4::date)`,
        [userId, `STMT-EMP-${randomUUID().slice(0, 8)}`, "Tester", "2026-01-01"],
      );
    } else if (role === "CUSTOMER") {
      if (employeeUserId) {
        await client.query(
          `
            INSERT INTO customers (user_id, national_id, date_of_birth, address, approval_status, reviewed_by, reviewed_at)
            VALUES ($1::bigint, $2, $3::date, $4, 'APPROVED', $5::bigint, $6::timestamptz)
          `,
          [userId, `STMT-NID-${randomUUID().slice(0, 8)}`, "2000-01-01", "Stmt Address", employeeUserId, new Date().toISOString()],
        );
      } else {
        await client.query(
          `INSERT INTO customers (user_id, national_id, date_of_birth, address, approval_status)
           VALUES ($1::bigint, $2, $3::date, $4, 'PENDING')`,
          [userId, `STMT-NID-${randomUUID().slice(0, 8)}`, "2000-01-01", "Stmt Address"],
        );
      }
    }

    const sid = randomUUID();
    const { token } = generateAccessToken({ id: userId, role, sid });
    const tokenHash = hashAccessToken(token);
    const expiresAt = new Date(Date.now() + 3600000).toISOString();
    await client.query(
      `INSERT INTO sessions (session_id, user_id, session_token_hash, expires_at)
       VALUES ($1::uuid, $2::bigint, $3, $4)`,
      [sid, userId, tokenHash, expiresAt],
    );
    await client.query("COMMIT");
    return { userId, token };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function httpRequest(
  method: string,
  path: string,
  token?: string,
): Promise<{ statusCode: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const server = createServer(app);
    server.listen(0, async () => {
      const addr = server.address() as { port: number };
      const opts: http.RequestOptions = {
        method,
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      };
      const req = http.request(opts, (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          server.close();
          resolve({ statusCode: res.statusCode!, body: data ? JSON.parse(data) : null });
        });
      });
      req.on("error", (err) => {
        server.close();
        reject(err);
      });
      req.end();
    });
  });
}

async function cleanup(
  employeeUserId: string,
  customerUserId?: string,
  accountId?: string,
): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const errors: Error[] = [];
    const deletions: Array<Promise<unknown>> = [];

    if (accountId) {
      deletions.push(client.query(`DELETE FROM failed_attempts WHERE account_id = $1::bigint`, [accountId]));
      deletions.push(client.query(
        `DELETE FROM journal_entry_lines WHERE journal_entry_id IN (SELECT je.journal_entry_id FROM journal_entries je JOIN transactions t ON je.transaction_id = t.transaction_id WHERE t.source_account_id = $1::bigint OR t.destination_account_id = $1::bigint)`,
        [accountId],
      ));
      deletions.push(client.query(
        `DELETE FROM journal_entries WHERE transaction_id IN (SELECT transaction_id FROM transactions WHERE source_account_id = $1::bigint OR destination_account_id = $1::bigint)`,
        [accountId],
      ));
      deletions.push(client.query(`DELETE FROM transactions WHERE source_account_id = $1::bigint OR destination_account_id = $1::bigint`, [accountId]));
      deletions.push(client.query(`DELETE FROM bank_accounts WHERE account_id = $1::bigint`, [accountId]));
    }

    const userIds = customerUserId ? [employeeUserId, customerUserId] : [employeeUserId];
    deletions.push(client.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::bigint[]) OR entity_id = ANY($1::bigint[])`, [userIds]));
    deletions.push(client.query(`DELETE FROM sessions WHERE user_id = ANY($1::bigint[])`, [userIds]));

    if (customerUserId) {
      deletions.push(client.query(`DELETE FROM bank_accounts WHERE customer_id = $1::bigint`, [customerUserId]));
      deletions.push(client.query(`DELETE FROM customers WHERE user_id = $1::bigint`, [customerUserId]));
    }
    deletions.push(client.query(`DELETE FROM fees WHERE updated_by_employee_id = ANY($1::bigint[])`, [userIds]));
    deletions.push(client.query(`DELETE FROM employees WHERE user_id = ANY($1::bigint[])`, [userIds]));
    deletions.push(client.query(`DELETE FROM users WHERE user_id = ANY($1::bigint[])`, [userIds]));

    for (const deletion of deletions) {
      try {
        await deletion;
      } catch (err) {
        errors.push(err instanceof Error ? err : new Error(String(err)));
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, `cleanup failed for employee ${employeeUserId}`);
    }
  } finally {
    if (client) await client.release();
  }
}

// ── Tests ────

test("integration: CUSTOMER can view own account statement", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "500.00",
    description: "Test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await createWithdrawal({
    sourceAccountId: accountId,
    amount: "200.00",
    description: "Test withdrawal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const from = "2026-01-01T00:00:00Z";
  const to = "2026-12-31T23:59:59Z";

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { status: string; data: unknown };
  assert.equal(body.status, "success");
  const data = body.data as {
    account_id: string;
    account_number: string;
    summary: {
      opening_balance: string;
      closing_balance: string;
      total_debits: string;
      total_credits: string;
      net_change: string;
      by_type: Array<{ transaction_type: string; count: number; total_debit: string; total_credit: string }>;
    };
    items: Array<{
      transaction_id: string;
      transaction_type: string;
      status: string;
      type: "DEBIT" | "CREDIT";
      amount: string;
      running_balance: string;
    }>;
    pagination: { page: number; page_size: number; total_items: number; total_pages: number };
  };

  assert.equal(data.account_id, accountId);
  assert.equal(data.summary.opening_balance, "1000.00");
  assert.equal(data.summary.closing_balance, "1300.00");
  assert.equal(data.summary.total_debits, "200.00");
  assert.equal(data.summary.total_credits, "500.00");
  assert.equal(data.summary.net_change, "300.00");
  assert.equal(data.pagination.total_items, 2);

  assert.equal(data.items.length, 2);
  const creditItem = data.items.find((i) => i.type === "CREDIT");
  const debitItem = data.items.find((i) => i.type === "DEBIT");
  assert.ok(creditItem, "Should have a CREDIT item (deposit)");
  assert.ok(debitItem, "Should have a DEBIT item (withdrawal)");
  if (creditItem) {
    assert.equal(creditItem.amount, "500.00");
    assert.equal(creditItem.running_balance, "1500.00");
  }
  if (debitItem) {
    assert.equal(debitItem.amount, "200.00");
    assert.equal(debitItem.running_balance, "1300.00");
  }

  const firstItem = data.items[0];
  assert.equal((firstItem as { initiated_by_user_id?: string }).initiated_by_user_id, undefined);
  assert.equal((firstItem as { processed_by_employee_id?: string }).processed_by_employee_id, undefined);
});

test("integration: CUSTOMER gets 403 for another customer's account", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const customerUserId = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId.userId); });
  let accountId: string | undefined;
  t.after(async () => {
    if (accountId) await cleanup(employeeUserId, customerUserId.userId, accountId);
    else await cleanup(employeeUserId, customerUserId.userId);
  });

  accountId = await createAccountWithEmployee(customerUserId.userId, employeeUserId);

  const { token: otherToken, userId: otherCustomerUserId } = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  t.after(async () => { await cleanup(otherCustomerUserId); });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z`,
    otherToken,
  );

  assert.equal(res.statusCode, 403);
});

test("integration: EMPLOYEE can view any account's statement", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  const { token: employeeToken, userId: reviewerEmployeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanup(reviewerEmployeeUserId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "300.00",
    description: "Employee deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z`,
    employeeToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { status: string; data: unknown };
  assert.equal(body.status, "success");
  const data = body.data as {
    items: Array<{ initiated_by_user_id?: string; processed_by_employee_id?: string | null }>;
    summary: { closing_balance: string };
  };
  assert.equal(data.summary.closing_balance, "1300.00");
  assert.equal(data.items.length, 1);

  const item = data.items[0];
  assert.equal(item.initiated_by_user_id, employeeUserId);
  assert.equal(item.processed_by_employee_id, employeeUserId);
});

test("integration: ADMIN can view any account's statement", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  const { token: adminToken, userId: adminUserId } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanup(adminUserId); });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z`,
    adminToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { status: string; data: { summary: { closing_balance: string } } };
  assert.equal(body.status, "success");
  assert.equal(body.data.summary.closing_balance, "1000.00");
});

test("integration: non-existent account returns 404", async (t) => {
  const { token: employeeToken, userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanup(employeeUserId); });

  const res = await httpRequest(
    "GET",
    "/api/accounts/999999999999999999/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z",
    employeeToken,
  );

  assert.equal(res.statusCode, 404);
});

test("integration: unauthenticated request returns 401", async (t) => {
  const res = await httpRequest(
    "GET",
    "/api/accounts/1/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z",
  );

  assert.equal(res.statusCode, 401);
});

test("integration: neither from nor to returns full statement", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "500.00",
    description: "Test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await createWithdrawal({
    sourceAccountId: accountId,
    amount: "200.00",
    description: "Test withdrawal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { summary: { opening_balance: string; closing_balance: string; total_debits: string; total_credits: string; net_change: string }; items: unknown[]; pagination: { total_items: number } } };
  assert.equal(body.data.summary.opening_balance, "0.00");
  assert.equal(body.data.summary.closing_balance, "1300.00");
  assert.equal(body.data.summary.total_debits, "200.00");
  assert.equal(body.data.summary.total_credits, "1500.00");
  assert.equal(body.data.summary.net_change, "1300.00");
  assert.equal(body.data.pagination.total_items, 3);
});

test("integration: only from supplied", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Before from",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `
      UPDATE journal_entries je
      SET entry_date = '2025-06-01T00:00:00Z'::timestamptz
      FROM transactions t
      INNER JOIN transaction_types tt ON tt.transaction_type_id = t.transaction_type_id
      WHERE je.transaction_id = t.transaction_id
        AND t.destination_account_id = $1::bigint
        AND tt.name = 'DEPOSIT'
        AND je.description = 'Before from'
    `,
    [accountId],
  );

  await createDeposit({
    destinationAccountId: accountId,
    amount: "200.00",
    description: "After from",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { summary: { opening_balance: string; closing_balance: string; total_debits: string; total_credits: string }; items: unknown[] } };
  assert.equal(body.data.summary.opening_balance, "1100.00");
  assert.equal(body.data.summary.closing_balance, "1300.00");
  assert.equal(body.data.summary.total_debits, "0.00");
  assert.equal(body.data.summary.total_credits, "200.00");
  assert.equal(body.data.items.length, 1);
});

test("integration: only to supplied", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Before to",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `
      UPDATE journal_entries je
      SET entry_date = '2025-06-01T00:00:00Z'::timestamptz
      FROM transactions t
      INNER JOIN transaction_types tt ON tt.transaction_type_id = t.transaction_type_id
      WHERE je.transaction_id = t.transaction_id
        AND t.destination_account_id = $1::bigint
        AND tt.name = 'DEPOSIT'
        AND je.description = 'Before to'
    `,
    [accountId],
  );

  await createDeposit({
    destinationAccountId: accountId,
    amount: "200.00",
    description: "After to",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `
      UPDATE journal_entries je
      SET entry_date = '2027-06-01T00:00:00Z'::timestamptz
      FROM transactions t
      INNER JOIN transaction_types tt ON tt.transaction_type_id = t.transaction_type_id
      WHERE je.transaction_id = t.transaction_id
        AND t.destination_account_id = $1::bigint
        AND tt.name = 'DEPOSIT'
        AND je.description = 'After to'
    `,
    [accountId],
  );

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?to=2026-12-31T23:59:59Z`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { summary: { opening_balance: string; closing_balance: string; total_debits: string; total_credits: string }; items: unknown[] } };
  assert.equal(body.data.summary.opening_balance, "0.00");
  assert.equal(body.data.summary.closing_balance, "1100.00");
  assert.equal(body.data.summary.total_debits, "0.00");
  assert.equal(body.data.summary.total_credits, "1100.00");
  assert.equal(body.data.items.length, 2);
});

test("integration: from > to returns 400", async (t) => {
  const { token: customerToken, userId: customerUserId } = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  t.after(async () => { await cleanup(customerUserId); });

  const res = await httpRequest(
    "GET",
    "/api/accounts/1/statement?from=2026-12-31T23:59:59Z&to=2026-01-01T00:00:00Z",
    customerToken,
  );

  assert.equal(res.statusCode, 400);
});

test("integration: date range filtering excludes entries outside range", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `
      UPDATE journal_entries je
      SET entry_date = '2025-01-01T00:00:00Z'::timestamptz
      FROM transactions t
      INNER JOIN transaction_types tt ON tt.transaction_type_id = t.transaction_type_id
      WHERE je.transaction_id = t.transaction_id
        AND t.destination_account_id = $1::bigint
        AND tt.name = 'DEPOSIT'
        AND je.description = 'Test deposit'
    `,
    [accountId],
  );

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { summary: { closing_balance: string }; items: unknown[] } };
  assert.equal(body.data.summary.closing_balance, "1100.00");
  assert.equal(body.data.items.length, 0);
});

test("integration: transaction_type filter works", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await createWithdrawal({
    sourceAccountId: accountId,
    amount: "50.00",
    description: "Test withdrawal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z&transaction_type=WITHDRAWAL`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: Array<{ transaction_type: string }>; summary: { total_debits: string; by_type: unknown[] } } };
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].transaction_type, "WITHDRAWAL");
  assert.equal(body.data.summary.total_debits, "50.00");
});

test("integration: status filter works", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z&status=COMPLETED`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: Array<{ status: string }> } };
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].status, "COMPLETED");
});

test("integration: pagination works", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  for (let i = 0; i < 3; i++) {
    await createDeposit({
      destinationAccountId: accountId,
      amount: "100.00",
      description: `Deposit ${i + 1}`,
      idempotencyKey: randomUUID(),
      employeeUserId,
    });
  }

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z&page=1&page_size=2`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: unknown[]; pagination: { total_items: number; total_pages: number; page_size: number } } };
  assert.equal(body.data.items.length, 2);
  assert.equal(body.data.pagination.total_items, 3);
  assert.equal(body.data.pagination.total_pages, 2);
  assert.equal(body.data.pagination.page_size, 2);
});

test("integration: empty account statement returns zero balances", async (t) => {
  const employeeUserId = await createEmployee();
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-01-01T00:00:00Z&to=2026-12-31T23:59:59Z`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { summary: { opening_balance: string; closing_balance: string; total_debits: string; total_credits: string; net_change: string }; items: unknown[]; pagination: { total_items: number } } };
  assert.equal(body.data.summary.opening_balance, "1000.00");
  assert.equal(body.data.summary.closing_balance, "1000.00");
  assert.equal(body.data.summary.total_debits, "0.00");
  assert.equal(body.data.summary.total_credits, "0.00");
  assert.equal(body.data.summary.net_change, "0.00");
  assert.equal(body.data.items.length, 0);
  assert.equal(body.data.pagination.total_items, 0);
});

test("integration: inclusive from/to boundaries", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Boundary test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `
      UPDATE journal_entries je
      SET entry_date = '2026-06-15T00:00:00Z'::timestamptz
      FROM transactions t
      WHERE je.transaction_id = t.transaction_id
        AND t.destination_account_id = $1::bigint
    `,
    [accountId],
  );

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=2026-06-15T00:00:00Z&to=2026-06-15T23:59:59Z`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: unknown[]; summary: { closing_balance: string } } };
  assert.equal(body.data.items.length, 2);
  assert.equal(body.data.summary.closing_balance, "1100.00");
});

test("integration: page 2 running balance includes page 1 deltas", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  const deposits = [];
  for (let i = 0; i < 3; i++) {
    const result = await createDeposit({
      destinationAccountId: accountId,
      amount: "100.00",
      description: `Page test deposit ${i + 1}`,
      idempotencyKey: randomUUID(),
      employeeUserId,
    });
    deposits.push(result.transaction.transaction_id);
  }

  // Backdate entry_dates to be sequential for deterministic ordering
  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-10T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.transaction_id = $1::bigint`,
    [deposits[0]],
  );
  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-11T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.transaction_id = $1::bigint`,
    [deposits[1]],
  );
  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-12T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.transaction_id = $1::bigint`,
    [deposits[2]],
  );

  const from = "2026-01-01T00:00:00Z";
  const to = "2026-12-31T23:59:59Z";

  const resPage1 = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}&page=1&page_size=2&order=desc`,
    customerToken,
  );
  assert.equal(resPage1.statusCode, 200);
  const page1 = resPage1.body as { data: { items: Array<{ running_balance: string }>; pagination: { total_items: number } } };
  assert.equal(page1.data.items.length, 2);
  assert.equal(page1.data.pagination.total_items, 3);

  const resPage2 = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}&page=2&page_size=2&order=desc`,
    customerToken,
  );
  assert.equal(resPage2.statusCode, 200);
  const page2 = resPage2.body as { data: { items: Array<{ running_balance: string }> } };
  assert.equal(page2.data.items.length, 1);

  // Page 2 item (oldest deposit) running balance = opening (1000) + its own delta (100) = 1100
  assert.equal(page2.data.items[0].running_balance, "1100.00");
});

test("integration: running balance same for asc and desc", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Sort test deposit 1",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });
  await createDeposit({
    destinationAccountId: accountId,
    amount: "200.00",
    description: "Sort test deposit 2",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-10T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.description = 'Sort test deposit 1'`,
  );
  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-11T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.description = 'Sort test deposit 2'`,
  );

  const from = "2026-01-01T00:00:00Z";
  const to = "2026-12-31T23:59:59Z";

  const resAsc = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}&order=asc`,
    customerToken,
  );
  const resDesc = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}&order=desc`,
    customerToken,
  );

  assert.equal(resAsc.statusCode, 200);
  assert.equal(resDesc.statusCode, 200);

  const asc = resAsc.body as { data: { items: Array<{ description: string | null; running_balance: string }> } };
  const desc = resDesc.body as { data: { items: Array<{ description: string | null; running_balance: string }> } };

  // Same items, same running balances regardless of sort direction
  const ascByDesc = new Map(asc.data.items.map((i) => [i.description, i.running_balance]));
  const descByDesc = new Map(desc.data.items.map((i) => [i.description, i.running_balance]));

  for (const [key, value] of ascByDesc) {
    assert.equal(descByDesc.get(key), value, `Running balance mismatch for ${key} between asc and desc`);
  }
});

test("integration: filtered items leave balances unchanged", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "100.00",
    description: "Filter deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });
  await createWithdrawal({
    sourceAccountId: accountId,
    amount: "50.00",
    description: "Filter withdrawal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const from = "2026-01-01T00:00:00Z";
  const to = "2026-12-31T23:59:59Z";

  const resAll = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}`,
    customerToken,
  );
  const resFiltered = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}&transaction_type=DEPOSIT`,
    customerToken,
  );

  assert.equal(resAll.statusCode, 200);
  assert.equal(resFiltered.statusCode, 200);

  const all = resAll.body as { data: { summary: { opening_balance: string; closing_balance: string; total_debits: string; total_credits: string }; items: unknown[] } };
  const filtered = resFiltered.body as { data: { summary: { opening_balance: string; closing_balance: string; total_debits: string; total_credits: string }; items: unknown[] } };

  // Balances must be identical regardless of filter
  assert.equal(filtered.data.summary.opening_balance, all.data.summary.opening_balance);
  assert.equal(filtered.data.summary.closing_balance, all.data.summary.closing_balance);

  // Only deposit items returned
  assert.equal(filtered.data.items.length, 1);
  assert.equal(all.data.items.length, 2);
});

test("integration: reversal accounting and summary", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  const depositResult = await createDeposit({
    destinationAccountId: accountId,
    amount: "500.00",
    description: "Reversal test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await createReversal({
    originalTransactionId: depositResult.transaction.transaction_id,
    reason: "Test reversal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-06-15T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.transaction_id = $1::bigint`,
    [depositResult.transaction.transaction_id],
  );

  const from = "2026-01-01T00:00:00Z";
  const to = "2026-12-31T23:59:59Z";

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: Array<{ transaction_type: string; type: string; amount: string; running_balance: string }>; summary: { closing_balance: string; by_type: Array<{ transaction_type: string; total_debit: string; total_credit: string }> } } };
  assert.equal(body.data.items.length, 2);

  const depositItem = body.data.items.find((i) => i.transaction_type === "DEPOSIT");
  const reversalItem = body.data.items.find((i) => i.transaction_type === "REVERSAL");
  assert.ok(depositItem, "Should have DEPOSIT item");
  assert.ok(reversalItem, "Should have REVERSAL item");
  assert.equal(depositItem.type, "CREDIT");
  assert.equal(depositItem.amount, "500.00");
  assert.equal(reversalItem.type, "DEBIT");
  assert.equal(reversalItem.amount, "500.00");

  // Reversal cancels deposit: closing balance = opening (1000) + 500 - 500 = 1000
  assert.equal(body.data.summary.closing_balance, "1000.00");

  // Summary should have separate DEPOSIT and REVERSAL buckets
  const depositBucket = body.data.summary.by_type.find((b) => b.transaction_type === "DEPOSIT");
  const reversalBucket = body.data.summary.by_type.find((b) => b.transaction_type === "REVERSAL");
  assert.ok(depositBucket, "Should have DEPOSIT summary bucket");
  assert.ok(reversalBucket, "Should have REVERSAL summary bucket");
  assert.equal(depositBucket.total_credit, "500.00");
  assert.equal(reversalBucket.total_debit, "500.00");
});

test("integration: running balance includes filtered-out transactions", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  // Withdrawal of 200.00 on 2026-01-10 — hidden when filtering by DEPOSIT only
  const withdrawalResult = await createWithdrawal({
    sourceAccountId: accountId,
    amount: "200.00",
    description: "Hidden withdrawal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });
  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-10T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.transaction_id = $1::bigint`,
    [withdrawalResult.transaction.transaction_id],
  );

  // Deposit of 500.00 on 2026-01-11 — shown when filtering by DEPOSIT only
  const depositResult = await createDeposit({
    destinationAccountId: accountId,
    amount: "500.00",
    description: "Visible deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });
  await pool.query(
    `UPDATE journal_entries je SET entry_date = '2026-01-11T00:00:00Z'::timestamptz FROM transactions t WHERE je.transaction_id = t.transaction_id AND t.transaction_id = $1::bigint`,
    [depositResult.transaction.transaction_id],
  );

  const from = "2026-01-01T00:00:00Z";
  const to = "2026-12-31T23:59:59Z";

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}&transaction_type=DEPOSIT`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: Array<{ transaction_type: string; running_balance: string; description: string | null }>; summary: { closing_balance: string } } };
  assert.equal(body.data.items.length, 1);

  const depositItem = body.data.items[0];
  assert.equal(depositItem.transaction_type, "DEPOSIT");
  assert.equal(depositItem.description, "Visible deposit");

  // Running balance = opening (1000) - withdrawal (200) + deposit (500) = 1300.00
  // Even though the withdrawal is filtered out of the display, its effect must be included.
  assert.equal(depositItem.running_balance, "1300.00");

  // Closing balance must also include the filtered-out withdrawal: 1000 - 200 + 500 = 1300.00
  assert.equal(body.data.summary.closing_balance, "1300.00");
});

test("integration: closing balance reconciles with bank_accounts.balance", async (t) => {
  const employeeUserId = await createEmployee();
  t.after(async () => { await cleanup(employeeUserId); });
  await setFeesToZero(employeeUserId);
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE", employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId); });
  const accountId = await createAccountWithEmployee(customerUserId, employeeUserId);
  t.after(async () => { await cleanup(employeeUserId, customerUserId, accountId); });

  await createDeposit({
    destinationAccountId: accountId,
    amount: "250.00",
    description: "Reconciliation deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });
  await createWithdrawal({
    sourceAccountId: accountId,
    amount: "75.00",
    description: "Reconciliation withdrawal",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  const from = "2026-01-01T00:00:00Z";
  const to = "9999-12-31T23:59:59Z";

  const res = await httpRequest(
    "GET",
    `/api/accounts/${accountId}/statement?from=${from}&to=${to}`,
    customerToken,
  );

  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { summary: { closing_balance: string } } };
  assert.equal(body.data.summary.closing_balance, "1175.00");

  // Verify against bank_accounts.balance
  const acctResult = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId],
  );
  assert.equal(acctResult.rows[0].balance, "1175.00");
});
