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
      [`Test ${role}`, `${role.toLowerCase()}-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`, role, userStatus]
    );
    const userId = userResult.rows[0].user_id;

    if (role === "EMPLOYEE" || role === "ADMIN") {
      await client.query(
        `INSERT INTO employees (user_id, employee_number, job_title, hire_date)
         VALUES ($1::bigint, $2, $3, $4::date)`,
        [userId, `EMP-${randomUUID().slice(0, 8)}`, "Tester", "2026-01-01"]
      );
    } else if (role === "CUSTOMER") {
      await client.query(
        `INSERT INTO customers (user_id, national_id, date_of_birth, address, approval_status)
         VALUES ($1::bigint, $2, $3::date, $4, 'PENDING')`,
        [userId, `NID-${randomUUID().slice(0, 8)}`, "2000-01-01", "Test Address"]
      );
    }

    const sid = randomUUID();
    const { token } = generateAccessToken({ id: userId, role, sid });
    const tokenHash = hashAccessToken(token);
    const expiresAt = new Date(Date.now() + 3600000).toISOString();

    await client.query(
      `INSERT INTO sessions (session_id, user_id, session_token_hash, expires_at)
       VALUES ($1::uuid, $2::bigint, $3, $4)`,
      [sid, userId, tokenHash, expiresAt]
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

// Each test creates its own admin user and filters audit queries by that
// actor_user_id so results are isolated from records created by other tests
// sharing the disposable database.
type AuditLogItem = {
  audit_log_id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: unknown;
  created_at: string;
};

type ListBody = {
  status: string;
  data: {
    items: AuditLogItem[];
    pagination: { page: number; page_size: number; total_items: number; total_pages: number };
  };
};

// --- Authorization tests ---

test("integration: unauthenticated request returns 401", async (t) => {
  const res = await httpRequest("GET", "/api/audit-logs");
  assert.equal(res.statusCode, 401);
});

test("integration: EMPLOYEE receives 403", async (t) => {
  const { userId: employeeUserId, token: employeeToken } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([employeeUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs", employeeToken);
  assert.equal(res.statusCode, 403);
});

test("integration: CUSTOMER receives 403", async (t) => {
  const { userId: customerUserId, token: customerToken } = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  t.after(async () => { await cleanupUsers([customerUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs", customerToken);
  assert.equal(res.statusCode, 403);
});

test("integration: ADMIN receives 200 with empty list for actor with no records", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.status, "success");
  assert.equal(body.data.items.length, 0);
  assert.equal(body.data.pagination.total_items, 0);
  assert.equal(body.data.pagination.total_pages, 0);
});

// --- Listing with actor info ---

test("integration: ADMIN can list audit records with actor info", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const now = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "55",
    details: { account_id: "55", account_number: "1234567890123456" },
    createdAt: now,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.items.length, 1);
  const item = body.data.items[0];
  assert.ok(/^\d+$/.test(item.audit_log_id), "audit_log_id should be a numeric string");
  assert.equal(item.actor_user_id, adminUserId);
  assert.equal(item.actor_name, "Test ADMIN");
  assert.equal(item.actor_role, "ADMIN");
  assert.equal(item.action, "ACCOUNT_OPENED");
  assert.equal(item.entity_type, "BANK_ACCOUNTS");
  assert.equal(item.entity_id, "55");
  assert.deepEqual(item.details, { account_id: "55", account_number: "1234567890123456" });
  assert.equal(body.data.pagination.total_items, 1);
});

// --- Filtering tests ---

test("integration: filter by actor_user_id", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });
  const { userId: otherUserId } = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  t.after(async () => { await cleanupUsers([otherUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "1",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: otherUserId,
    action: "ACCOUNT_CLOSED",
    entityType: "BANK_ACCOUNTS",
    entityId: "2",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 1);
  assert.equal(body.data.items[0].actor_user_id, adminUserId);
});

test("integration: filter by action", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "DEPOSIT_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "10",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "WITHDRAWAL_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "11",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&action=DEPOSIT_COMPLETED`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 1);
  assert.equal(body.data.items[0].action, "DEPOSIT_COMPLETED");
});

test("integration: filter by entity_type", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "1",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "EMPLOYEE_CREATED",
    entityType: "EMPLOYEES",
    entityId: "2",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&entity_type=BANK_ACCOUNTS`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 1);
  assert.equal(body.data.items[0].entity_type, "BANK_ACCOUNTS");
});

test("integration: filter by entity_id", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "100",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_CLOSED",
    entityType: "BANK_ACCOUNTS",
    entityId: "200",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest("GET", "/api/audit-logs?entity_id=100", adminToken);
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 1);
  assert.equal(body.data.items[0].entity_id, "100");
});

test("integration: filter by from and to dates (inclusive)", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const early = new Date("2026-12-15T08:00:00.000Z");
  const mid = new Date("2026-12-15T10:00:00.000Z");
  const late = new Date("2026-12-15T12:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "1",
    details: {},
    createdAt: early,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_CLOSED",
    entityType: "BANK_ACCOUNTS",
    entityId: "2",
    details: {},
    createdAt: mid,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "EMPLOYEE_CREATED",
    entityType: "EMPLOYEES",
    entityId: "3",
    details: {},
    createdAt: late,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&from=2026-12-15T10:00:00.000Z&to=2026-12-15T12:00:00.000Z`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 2);
  assert.ok(
    body.data.items.every((i) => i.action === "ACCOUNT_CLOSED" || i.action === "EMPLOYEE_CREATED"),
  );
});

test("integration: combined filters", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "1",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "2",
    details: {},
    createdAt: base,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_CLOSED",
    entityType: "BANK_ACCOUNTS",
    entityId: "3",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&action=ACCOUNT_OPENED&entity_type=BANK_ACCOUNTS`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.pagination.total_items, 2);
  assert.ok(
    body.data.items.every((i) => i.action === "ACCOUNT_OPENED" && i.entity_type === "BANK_ACCOUNTS"),
  );
});

// --- Empty results and validation ---

test("integration: empty results when no matching records", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs?entity_id=999999999999999999", adminToken);
  assert.equal(res.statusCode, 200);
  const body = res.body as ListBody;
  assert.equal(body.data.items.length, 0);
  assert.equal(body.data.pagination.total_items, 0);
  assert.equal(body.data.pagination.total_pages, 0);
});

test("integration: invalid actor_user_id returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs?actor_user_id=abc", adminToken);
  assert.equal(res.statusCode, 400);
});

test("integration: invalid entity_type returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs?entity_type=INVALID_TYPE", adminToken);
  assert.equal(res.statusCode, 400);
});

test("integration: invalid date format returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs?from=not-a-date", adminToken);
  assert.equal(res.statusCode, 400);
});

test("integration: from greater than to returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest(
    "GET",
    "/api/audit-logs?from=2026-12-15T12:00:00.000Z&to=2026-12-15T10:00:00.000Z",
    adminToken,
  );
  assert.equal(res.statusCode, 400);
});

// --- Pagination and sorting ---

test("integration: first page and second page", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  const records = Array.from({ length: 5 }, (_, i) => ({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: String(i + 1),
    details: { index: i },
    createdAt: new Date(base.getTime() + i * 1000),
  }));
  for (const record of records) {
    await insertAuditRecord(record);
  }

  const page1 = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&page_size=2&page=1&order=desc`,
    adminToken,
  );
  assert.equal(page1.statusCode, 200);
  const b1 = page1.body as ListBody;
  assert.equal(b1.data.items.length, 2);
  assert.equal(b1.data.pagination.page, 1);
  assert.equal(b1.data.pagination.page_size, 2);
  assert.equal(b1.data.pagination.total_items, 5);
  assert.equal(b1.data.pagination.total_pages, 3);

  const page2 = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&page_size=2&page=2&order=desc`,
    adminToken,
  );
  assert.equal(page2.statusCode, 200);
  const b2 = page2.body as { data: { items: AuditLogItem[] } };
  assert.equal(b2.data.items.length, 2);

  const page3 = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&page_size=2&page=3&order=desc`,
    adminToken,
  );
  assert.equal(page3.statusCode, 200);
  const b3 = page3.body as { data: { items: AuditLogItem[] } };
  assert.equal(b3.data.items.length, 1);
});

test("integration: empty page returns empty items", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "1",
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&page=2&page_size=1&order=desc`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: AuditLogItem[] } };
  assert.equal(body.data.items.length, 0);
});

test("integration: ASC and DESC ordering", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const t1 = new Date("2026-12-15T08:00:00.000Z");
  const t2 = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "1",
    details: {},
    createdAt: t1,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_CLOSED",
    entityType: "BANK_ACCOUNTS",
    entityId: "2",
    details: {},
    createdAt: t2,
  });

  const desc = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&order=desc`,
    adminToken,
  );
  const bDesc = desc.body as { data: { items: AuditLogItem[] } };
  assert.equal(bDesc.data.items[0].action, "ACCOUNT_CLOSED");
  assert.equal(bDesc.data.items[1].action, "ACCOUNT_OPENED");

  const asc = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&order=asc`,
    adminToken,
  );
  const bAsc = asc.body as { data: { items: AuditLogItem[] } };
  assert.equal(bAsc.data.items[0].action, "ACCOUNT_OPENED");
  assert.equal(bAsc.data.items[1].action, "ACCOUNT_CLOSED");
});

test("integration: stable ordering when timestamps are equal", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const sameTime = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: "10",
    details: {},
    createdAt: sameTime,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_CLOSED",
    entityType: "BANK_ACCOUNTS",
    entityId: "11",
    details: {},
    createdAt: sameTime,
  });
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "EMPLOYEE_CREATED",
    entityType: "EMPLOYEES",
    entityId: "12",
    details: {},
    createdAt: sameTime,
  });

  const page1 = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&page_size=2&page=1&order=desc`,
    adminToken,
  );
  const b1 = page1.body as { data: { items: AuditLogItem[]; pagination: { total_items: number } } };
  assert.equal(b1.data.pagination.total_items, 3);
  assert.equal(b1.data.items.length, 2);
  // With equal timestamps, audit_log_id DESC gives higher id first
  assert.ok(Number(b1.data.items[0].audit_log_id) > Number(b1.data.items[1].audit_log_id));

  const page2 = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}&page_size=2&page=2&order=desc`,
    adminToken,
  );
  const b2 = page2.body as { data: { items: AuditLogItem[] } };
  assert.equal(b2.data.items.length, 1);

  // Collect all ids across pages and verify no duplicates, all present
  const allIds = [
    ...b1.data.items.map((i) => i.audit_log_id),
    ...b2.data.items.map((i) => i.audit_log_id),
  ];
  assert.equal(new Set(allIds).size, 3);
});

test("integration: invalid page and page_size return 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res1 = await httpRequest("GET", "/api/audit-logs?page=0", adminToken);
  assert.equal(res1.statusCode, 400);

  const res2 = await httpRequest("GET", "/api/audit-logs?page_size=0", adminToken);
  assert.equal(res2.statusCode, 400);

  const res3 = await httpRequest("GET", "/api/audit-logs?page_size=101", adminToken);
  assert.equal(res3.statusCode, 400);
});

test("integration: unsupported sort field returns 400", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const res = await httpRequest("GET", "/api/audit-logs?sort=action", adminToken);
  assert.equal(res.statusCode, 400);
});

// --- Data integrity ---

test("integration: null actor IDs are handled", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: null,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: null,
    details: { note: "system" },
    createdAt: base,
  });

  const res = await httpRequest("GET", "/api/audit-logs?action=ACCOUNT_OPENED", adminToken);
  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: AuditLogItem[] } };
  // Find the null-actor record among results (action match may include others)
  const nullActorItem = body.data.items.find((i) => i.actor_user_id === null);
  assert.ok(nullActorItem, "expected a record with null actor_user_id");
  assert.equal(nullActorItem.actor_name, null);
  assert.equal(nullActorItem.actor_role, null);
  assert.equal(nullActorItem.entity_id, null);
  assert.deepEqual(nullActorItem.details, { note: "system" });
});

test("integration: BIGINT identifiers remain strings", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const bigId = "9223372036854775807";
  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "ACCOUNT_OPENED",
    entityType: "BANK_ACCOUNTS",
    entityId: bigId,
    details: {},
    createdAt: base,
  });

  const res = await httpRequest(`GET`, `/api/audit-logs?entity_id=${bigId}`, adminToken);
  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: AuditLogItem[] } };
  assert.equal(body.data.items.length, 1);
  assert.equal(typeof body.data.items[0].entity_id, "string");
  assert.equal(body.data.items[0].entity_id, bigId);
  assert.equal(typeof body.data.items[0].actor_user_id, "string");
  assert.equal(typeof body.data.items[0].audit_log_id, "string");
});

test("integration: JSONB details returned correctly and no secrets exposed", async (t) => {
  const { userId: adminUserId, token: adminToken } = await createAuthenticatedUser("ADMIN", "ACTIVE");
  t.after(async () => { await cleanupUsers([adminUserId]); });

  const base = new Date("2026-12-15T10:00:00.000Z");
  await insertAuditRecord({
    actorUserId: adminUserId,
    action: "TRANSFER_COMPLETED",
    entityType: "TRANSACTIONS",
    entityId: "77",
    details: { amount: "100.00", fee_amount: "10.00", source_account_id: "55", destination_account_id: "66" },
    createdAt: base,
  });

  const res = await httpRequest(
    "GET",
    `/api/audit-logs?actor_user_id=${adminUserId}`,
    adminToken,
  );
  assert.equal(res.statusCode, 200);
  const body = res.body as { data: { items: AuditLogItem[] } };
  assert.equal(body.data.items.length, 1);
  assert.deepEqual(body.data.items[0].details, {
    amount: "100.00",
    fee_amount: "10.00",
    source_account_id: "55",
    destination_account_id: "66",
  });
  const payload = JSON.stringify(body.data.items[0]);
  assert.ok(!payload.includes("password_hash"));
  assert.ok(!payload.includes("session_token_hash"));
  assert.ok(!payload.includes("access_token"));
});

test.after(async () => {
  await pool.end();
});


