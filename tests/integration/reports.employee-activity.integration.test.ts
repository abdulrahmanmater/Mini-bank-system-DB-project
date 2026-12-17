import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "crypto";
import { createServer } from "node:http";
import http from "node:http";
import { Pool, PoolClient } from "pg";

// Point the pg pool at the disposable test database BEFORE importing
// modules that create the pool (dotenv loads .env, but process.env
// values set here take precedence).
process.env.NODE_ENV = "test";
process.env.DB_NAME = "mini_bank_system_test";

import pool from "../../src/config/database";
import app from "../../src/app";
import { hashPassword } from "../../src/utils/password";
import { generateAccessToken } from "../../src/utils/jwt";
import { hashAccessToken } from "../../src/utils/token-hash";

const EMPLOYEE_AUDIT_ACTIONS = [
  "CUSTOMER_APPROVED",
  "CUSTOMER_REJECTED",
  "CUSTOMER_SUSPENDED",
  "CUSTOMER_REACTIVATED",
  "ACCOUNT_OPENED",
  "ACCOUNT_FROZEN",
  "ACCOUNT_ACTIVATED",
  "ACCOUNT_CLOSED",
  "DEPOSIT_COMPLETED",
  "WITHDRAWAL_COMPLETED",
  "TRANSACTION_REVERSED",
  "EMPLOYEE_CREATED",
  "EMPLOYEE_UPDATED",
  "EMPLOYEE_SUSPENDED",
  "EMPLOYEE_REACTIVATED",
] as const;

async function createAuthenticatedUser(
  role: "EMPLOYEE" | "ADMIN" | "CUSTOMER",
  userStatus: "ACTIVE" | "SUSPENDED" = "ACTIVE",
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
      [
        `Test ${role}`,
        `${role.toLowerCase()}-${randomUUID()}@integration.test`,
        passwordHash,
        `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`,
        role,
        userStatus,
      ],
    );
    const userId = userResult.rows[0].user_id;

    if (role === "EMPLOYEE" || role === "ADMIN") {
      await client.query(
        `INSERT INTO employees (user_id, employee_number, job_title, hire_date)
         VALUES ($1::bigint, $2, $3, $4::date)`,
        [userId, `EMP-${randomUUID().slice(0, 8)}`, "Tester", "2026-01-01"],
      );
    } else if (role === "CUSTOMER") {
      await client.query(
        `INSERT INTO customers (user_id, national_id, date_of_birth, address, approval_status)
         VALUES ($1::bigint, $2, $3::date, $4, 'PENDING')`,
        [userId, `NID-${randomUUID().slice(0, 8)}`, "2000-01-01", "Test Address"],
      );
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

async function insertAuditRecord(input: {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: Date;
}): Promise<void> {
  await pool.query(
    `
      INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, created_at)
      VALUES ($1::bigint, $2, $3::audit_entity_type, $4::bigint, $5::jsonb, $6::timestamptz)
    `,
    [
      input.actorUserId,
      input.action,
      input.entityType,
      input.entityId,
      JSON.stringify(input.details),
      input.createdAt,
    ],
  );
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

async function cleanupUsers(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const errors: Error[] = [];
    const deletions = [
      client.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::bigint[]) OR entity_id = ANY($1::bigint[])`, [userIds]),
      client.query(`DELETE FROM sessions WHERE user_id = ANY($1::bigint[])`, [userIds]),
      client.query(`DELETE FROM employees WHERE user_id = ANY($1::bigint[])`, [userIds]),
      client.query(`DELETE FROM customers WHERE user_id = ANY($1::bigint[])`, [userIds]),
      client.query(`DELETE FROM users WHERE user_id = ANY($1::bigint[])`, [userIds]),
    ];
    for (const deletion of deletions) {
      try {
        await deletion;
      } catch (err) {
        errors.push(err instanceof Error ? err : new Error(String(err)));
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(errors, `cleanupUsers failed for ${userIds.length} user(s)`);
    }
  } finally {
    if (client) await client.release();
  }
}

type ReportItem = {
  employee_id: string;
  employee_number: string;
  employee_name: string;
  employee_role: string;
  employee_status: string;
  total_activity: string;
  counts_by_action: Record<string, string>;
  first_activity_at: string | null;
  last_activity_at: string | null;
};

type ListBody = {
  status: string;
  data: {
    items: ReportItem[];
    pagination: { page: number; page_size: number; total_items: number; total_pages: number };
  };
};

// --- Authorization tests ---

test("integration: unauthenticated request returns 401", async (t) => {
  const res = await httpRequest("GET", "/api/reports/employee-activity");
  assert.equal(res.statusCode, 401);
});

test("integration: EMPLOYEE receives 403", async (t) => {
  const { userId: employeeUserId, token: employeeToken } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([employeeUserId]); });

  const res = await httpRequest("GET", "/api/reports/employee-activity", employeeToken);
  assert.equal(res.statusCode, 403);
});

test("integration: CUSTOMER receives 403", async (t) => {
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  t.after(async () => { await cleanupUsers([customerUserId]); });

  const res = await httpRequest("GET", "/api/reports/employee-activity", customerToken);
  assert.equal(res.statusCode, 403);
});

test("integration: ADMIN receives 200 with empty list when no employees", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.status, "success");
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.pagination.total_items, 1);
  assert.equal(body.data.pagination.total_pages, 1);
});

// --- Zero activity employees ---

test("integration: employees with zero activity are included with zero counts and null timestamps", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 2);

  const item = body.data.items.find((i) => i.employee_id === employeeUserId);
  assert.ok(item, "expected the employee to appear in the report");
  assert.equal(item.total_activity, "0");
  assert.equal(item.first_activity_at, null);
  assert.equal(item.last_activity_at, null);
  for (const action of EMPLOYEE_AUDIT_ACTIONS) {
    assert.equal(item.counts_by_action[action], "0", `expected ${action} count to be 0`);
  }
  assert.equal(typeof item.employee_id, "string");
  assert.equal(typeof item.total_activity, "string");
});

// --- Correct total and per-action counts ---

test("integration: total activity equals sum of the 15 action counts", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  const actionCounts: Record<string, number> = {
    CUSTOMER_APPROVED: 2,
    DEPOSIT_COMPLETED: 3,
    EMPLOYEE_UPDATED: 1,
  };

  let offsetSeconds = 0;
  for (const [action, count] of Object.entries(actionCounts)) {
    for (let i = 0; i < count; i += 1) {
      await insertAuditRecord({
        actorUserId: employeeUserId,
        action,
        entityType: "EMPLOYEES",
        entityId: null,
        details: {},
        createdAt: new Date(base.getTime() + offsetSeconds * 1000),
      });
      offsetSeconds += 1;
    }
  }

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(item.total_activity, "6");

  let sum = 0n;
  for (const action of EMPLOYEE_AUDIT_ACTIONS) {
    sum += BigInt(item.counts_by_action[action]);
  }
  assert.equal(BigInt(item.total_activity), sum);
  assert.equal(item.counts_by_action.CUSTOMER_APPROVED, "2");
  assert.equal(item.counts_by_action.DEPOSIT_COMPLETED, "3");
  assert.equal(item.counts_by_action.EMPLOYEE_UPDATED, "1");
});

// --- Exclusion of customer-initiated TRANSFER_COMPLETED ---

test("integration: customer-initiated TRANSFER_COMPLETED is excluded from employee activity", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });
  const { userId: customerUserId } = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId, customerUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  // Employee-initiated action
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: base,
  });
  // Customer-initiated TRANSFER_COMPLETED (actor is a customer user_id)
  await insertAuditRecord({
    actorUserId: customerUserId,
    action: "TRANSFER_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "2",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(item.total_activity, "1");
  assert.equal(item.counts_by_action.DEPOSIT_COMPLETED, "1");
});

// --- Exclusion of unsupported/future actions ---

test("integration: unsupported/future audit actions do not contribute to totals", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "FUTURE_AUDIT_ACTION",
    entityType: "TRANSACTIONS",
    entityId: "2",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(item.total_activity, "1");
  assert.equal(item.counts_by_action.DEPOSIT_COMPLETED, "1");
  for (const action of EMPLOYEE_AUDIT_ACTIONS) {
    if (action !== "DEPOSIT_COMPLETED") {
      assert.equal(item.counts_by_action[action], "0", `expected ${action} count to be 0`);
    }
  }
});

// --- Exclusion of NULL actors ---

test("integration: NULL actor audit records are not attributed to any employee", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: null,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: null,
    details: { note: "system" },
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 2);
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(item.total_activity, "0");
});

// --- Date interval boundaries (half-open [from, to)) ---

test("integration: half-open date interval includes from and excludes to", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const from = new Date("2026-12-15T10:00:00.000Z");
  const mid = new Date("2026-12-15T11:00:00.000Z");
  const to = new Date("2026-12-15T12:00:00.000Z");
  const beforeFrom = new Date("2026-12-15T09:00:00.000Z");

  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: beforeFrom,
  });
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "2",
    details: {},
    createdAt: from,
  });
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "3",
    details: {},
    createdAt: mid,
  });
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "4",
    details: {},
    createdAt: to,
  });

  const res = await httpRequest(
    "GET",
    `/api/reports/employee-activity?from=${from.toISOString()}&to=${to.toISOString()}`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(item.total_activity, "2");
  assert.equal(item.counts_by_action.DEPOSIT_COMPLETED, "2");
});

// --- Employee filtering ---

test("integration: employee_id filter limits results to that employee", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeA } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeA]); });
  const { userId: employeeB } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeA, employeeB]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: employeeA,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z&employee_id=${employeeB}`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 1);
  assert.equal(body.data.items.length, 1);
  assert.equal(body.data.items[0].employee_id, employeeB);
  assert.equal(body.data.items[0].total_activity, "0");
});

// --- First and last activity timestamps ---

test("integration: first and last activity timestamps are preserved", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const first = new Date("2026-12-15T08:00:00.000Z");
  const last = new Date("2026-12-15T17:30:00.000Z");
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: first,
  });
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "WITHDRAWAL_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "2",
    details: {},
    createdAt: last,
  });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(item.first_activity_at, first.toISOString());
  assert.equal(item.last_activity_at, last.toISOString());
});

// --- Suspended employees' historical activity remains visible ---

test("integration: suspended employees' historical activity remains visible", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: base,
  });

  // Suspend the employee after recording activity.
  await pool.query(`UPDATE users SET status = 'SUSPENDED' WHERE user_id = $1::bigint`, [employeeUserId]);

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.ok(item, "expected the suspended employee to appear");
  assert.equal(item.employee_status, "SUSPENDED");
  assert.equal(item.total_activity, "1");
});

// --- Pagination and deterministic sorting ---

test("integration: pagination and deterministic sorting by total_activity desc", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeA } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeA]); });
  const { userId: employeeB } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeA, employeeB]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  // employeeA: 3 deposits; employeeB: 1 deposit
  for (let i = 0; i < 3; i += 1) {
    await insertAuditRecord({
      actorUserId: employeeA,
      action: "DEPOSIT_COMPLETED",
      entityType: "TRANSACTIONS",
      entityId: String(i + 1),
      details: {},
      createdAt: new Date(base.getTime() + i * 1000),
    });
  }
  await insertAuditRecord({
    actorUserId: employeeB,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "10",
    details: {},
    createdAt: base,
  });

  const page1 = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z&page=1&page_size=1&order=desc",
    adminToken,
  );
  assert.equal(page1.statusCode, 200);
  const b1 = page1.body as ListBody;
  assert.equal(b1.data.pagination.total_items, 3);
  assert.equal(b1.data.pagination.total_pages, 3);
  assert.equal(b1.data.items.length, 1);
  assert.equal(b1.data.items[0].employee_id, employeeA);
  assert.equal(b1.data.items[0].total_activity, "3");

  const page2 = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z&page=2&page_size=1&order=desc",
    adminToken,
  );
  assert.equal(page2.statusCode, 200);
  const b2 = page2.body as ListBody;
  assert.equal(b2.data.items.length, 1);
  assert.equal(b2.data.items[0].employee_id, employeeB);
  assert.equal(b2.data.items[0].total_activity, "1");
});

// --- Count query counts employees, not audit records ---

test("integration: count query counts employees including zero-activity employees", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeA } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeA]); });
  const { userId: employeeB } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeA, employeeB]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  // employeeA has 4 audit records; employeeB has none
  for (let i = 0; i < 4; i += 1) {
    await insertAuditRecord({
      actorUserId: employeeA,
      action: "DEPOSIT_COMPLETED",
      entityType: "TRANSACTIONS",
      entityId: String(i + 1),
      details: {},
      createdAt: new Date(base.getTime() + i * 1000),
    });
  }

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  // 3 employees exist (admin + employeeA + employeeB) => total_items is 3
  assert.equal(body.data.pagination.total_items, 3);
  assert.equal(body.data.items.length, 3);
});

// --- Validation ---

test("integration: invalid date format returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=not-a-date&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 400);
});

test("integration: from greater than or equal to to returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const resEqual = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T10:00:00.000Z&to=2026-12-15T10:00:00.000Z",
    adminToken,
  );
  assert.equal(resEqual.statusCode, 400);

  const resGreater = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T12:00:00.000Z&to=2026-12-15T10:00:00.000Z",
    adminToken,
  );
  assert.equal(resGreater.statusCode, 400);
});

test("integration: invalid employee_id returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z&employee_id=abc",
    adminToken,
  );
  assert.equal(res.statusCode, 400);
});

test("integration: invalid page_size returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z&page_size=0",
    adminToken,
  );
  assert.equal(res.statusCode, 400);
});

test("integration: unsupported sort field returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z&sort=action",
    adminToken,
  );
  assert.equal(res.statusCode, 400);
});

// --- BIGINT values preserved as strings ---

test("integration: BIGINT identifiers and counts remain strings", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: employeeUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId, employeeUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: employeeUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "1",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    "/api/reports/employee-activity?from=2026-12-15T00:00:00.000Z&to=2026-12-16T00:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  const item = body.data.items.find((i) => i.employee_id === employeeUserId)!;
  assert.equal(typeof item.employee_id, "string");
  assert.equal(item.employee_id, employeeUserId);
  assert.equal(typeof item.total_activity, "string");
  assert.equal(typeof item.counts_by_action.DEPOSIT_COMPLETED, "string");
});

test.after(async () => {
  await pool.end();
});


