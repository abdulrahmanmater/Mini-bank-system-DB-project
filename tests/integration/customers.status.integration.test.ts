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
import {
  updateCustomerStatus,
  listCustomers,
  reviewCustomer,
} from "../../src/services/customers.service";
import { createDeposit } from "../../src/services/transactions.service";
import { createWithdrawal, createTransfer } from "../../src/services/transactions.service";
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
      ["Integration Test Employee", `emp-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`]
    );
    const userId = userResult.rows[0].user_id;

    await client.query(
      `
        INSERT INTO employees (user_id, employee_number, job_title, hire_date)
        VALUES ($1::bigint, $2, $3, $4::date)
      `,
      [userId, `EMP-INT-${randomUUID().slice(0, 8)}`, "Integration Teller", "2026-01-01"]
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

async function createCustomer(
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED" = "PENDING",
  userStatus: "ACTIVE" | "SUSPENDED" = "ACTIVE",
  employeeUserId?: string
): Promise<string> {
  const passwordHash = await hashPassword("testpass123");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userResult = await client.query<{ user_id: string }>(
      `
        INSERT INTO users (full_name, email, password_hash, phone, role, status)
        VALUES ($1, $2, $3, $4, 'CUSTOMER', $5::user_status)
        RETURNING user_id::text AS user_id
      `,
      ["Integration Test Customer", `cust-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`, userStatus]
    );
    const userId = userResult.rows[0].user_id;

    const hasReviewFields = employeeUserId && (approvalStatus === "APPROVED" || approvalStatus === "REJECTED");
    const reviewedBy = hasReviewFields ? `, $6::bigint, $7::timestamptz` : "";
    const reviewedParams = hasReviewFields
      ? [employeeUserId, new Date().toISOString()]
      : [];

    await client.query(
      `
        INSERT INTO customers (user_id, national_id, date_of_birth, address, approval_status${reviewedBy ? ", reviewed_by, reviewed_at" : ""})
        VALUES ($1::bigint, $2, $3::date, $4, $5::customer_approval_status${reviewedBy})
      `,
      [userId, `NID-INT-${randomUUID().slice(0, 8)}`, "2000-01-01", "Integration Address", approvalStatus, ...reviewedParams]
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

async function createAccountWithEmployee(customerUserId: string, employeeUserId: string): Promise<string> {
  const typeResult = await pool.query<{ account_type_id: string }>(
    `SELECT account_type_id::text AS account_type_id FROM account_types WHERE name = 'SAVINGS' LIMIT 1`
  );
  const accountTypeId = typeResult.rows[0].account_type_id;

  const result = await pool.query<{ account_id: string }>(
    `
      INSERT INTO bank_accounts (account_number, customer_id, account_type_id, opened_by_employee_id, balance, status)
      VALUES ($1, $2::bigint, $3::bigint, $4::bigint, 1000.00, 'ACTIVE')
      RETURNING account_id::text AS account_id
    `,
    ["INT" + Math.floor(Math.random() * 1000000000).toString().padStart(9, "0"), customerUserId, accountTypeId, employeeUserId]
  );
  return result.rows[0].account_id;
}

async function cleanup(employeeUserId: string, customerUserId?: string, accountId?: string): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const errors: Error[] = [];
    const deletions: Array<Promise<unknown>> = [];

    if (accountId) {
      deletions.push(client.query(`DELETE FROM failed_attempts WHERE account_id = $1::bigint`, [accountId]));
      deletions.push(client.query(`DELETE FROM journal_entry_lines WHERE journal_entry_id IN (SELECT je.journal_entry_id FROM journal_entries je JOIN transactions t ON je.transaction_id = t.transaction_id WHERE t.source_account_id = $1::bigint OR t.destination_account_id = $1::bigint)`, [accountId]));
      deletions.push(client.query(`DELETE FROM journal_entries WHERE transaction_id IN (SELECT transaction_id FROM transactions WHERE source_account_id = $1::bigint OR destination_account_id = $1::bigint)`, [accountId]));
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

test("integration: EMPLOYEE can suspend a customer", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  const result = await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Fraud investigation",
  });

  assert.equal(result.status, "SUSPENDED");

  // Verify DB state
  const userResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userResult.rows[0].status, "SUSPENDED");

  // Verify session deleted
  const sessionResult = await pool.query(
    `SELECT count(*) AS cnt FROM sessions WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(parseInt(sessionResult.rows[0].cnt, 10), 0);

  // Verify audit record
  const auditResult = await pool.query(
    `
      SELECT action, entity_type, entity_id, user_id, details
      FROM audit_logs
      WHERE entity_id = $1::bigint AND entity_type = 'CUSTOMERS'
      ORDER BY created_at DESC LIMIT 1
    `,
    [custId]
  );
  assert.equal(auditResult.rows.length, 1);
  assert.equal(auditResult.rows[0].action, "CUSTOMER_SUSPENDED");
  assert.equal(auditResult.rows[0].entity_type, "CUSTOMERS");
  assert.equal(auditResult.rows[0].entity_id, custId);
  assert.equal(auditResult.rows[0].user_id, empId);
  const details = auditResult.rows[0].details as Record<string, unknown>;
  assert.equal(details.reason, "Fraud investigation");
  assert.equal(details.previous_status, "ACTIVE");
  assert.equal(details.new_status, "SUSPENDED");
});

test("integration: EMPLOYEE can reactivate a suspended customer", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("APPROVED", "SUSPENDED", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  // Verify zero sessions exist before reactivation (suspended customers have no sessions)
  const beforeSessionCount = await pool.query(
    `SELECT count(*) AS cnt FROM sessions WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(parseInt(beforeSessionCount.rows[0].cnt, 10), 0);

  const result = await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "ACTIVE",
  });

  assert.equal(result.status, "ACTIVE");

  // Verify DB state
  const userResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userResult.rows[0].status, "ACTIVE");

  // Verify reactivation does NOT create a session
  const afterSessionCount = await pool.query(
    `SELECT count(*) AS cnt FROM sessions WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(parseInt(afterSessionCount.rows[0].cnt, 10), 0);

  // Verify audit record
  const auditResult = await pool.query(
    `SELECT action FROM audit_logs WHERE entity_id = $1::bigint AND entity_type = 'CUSTOMERS' ORDER BY created_at DESC LIMIT 1`,
    [custId]
  );
  assert.equal(auditResult.rows[0].action, "CUSTOMER_REACTIVATED");

  // Verify approval_status unchanged
  const customerResult = await pool.query<{ approval_status: string }>(
    `SELECT approval_status FROM customers WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(customerResult.rows[0].approval_status, "APPROVED");
});

test("integration: re-suspension after reactivation is allowed", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  // First suspension
  await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "First suspension",
  });

  // Reactivation
  await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "ACTIVE",
  });

  // Re-suspension
  const result = await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Second suspension",
  });

  assert.equal(result.status, "SUSPENDED");

  const userResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userResult.rows[0].status, "SUSPENDED");
});

test("integration: same-status transition returns 409", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  // Suspend first
  await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Initial suspension",
  });

  // Try to suspend again (same status)
  let threw = false;
  try {
    await updateCustomerStatus({
      customerId: custId,
      actorUserId: empId,
      status: "SUSPENDED",
      reason: "Duplicate suspension",
    });
  } catch (error) {
    threw = true;
    assert.ok(error instanceof Error);
    assert.equal((error as { statusCode?: number }).statusCode, 409);
  }
  assert.equal(threw, true, "Expected ConflictError for same-status transition");

  // Reactivate
  await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "ACTIVE",
  });

  // Try to reactivate again (same status)
  threw = false;
  try {
    await updateCustomerStatus({
      customerId: custId,
      actorUserId: empId,
      status: "ACTIVE",
    });
  } catch (error) {
    threw = true;
    assert.equal((error as { statusCode?: number }).statusCode, 409);
  }
  assert.equal(threw, true, "Expected ConflictError for same-status reactivation");
});

test("integration: missing/non-customer target returns 404", async (t) => {
  let employeeUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  const empId = employeeUserId!;

  let threw = false;
  try {
    await updateCustomerStatus({
      customerId: "999999999999999999",
      actorUserId: empId,
      status: "SUSPENDED",
      reason: "No such customer",
    });
  } catch (error) {
    threw = true;
    assert.equal((error as { statusCode?: number }).statusCode, 404);
  }
  assert.equal(threw, true, "Expected NotFoundError for non-customer target");
});

test("integration: PENDING customer can be suspended", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("PENDING", "ACTIVE");
  const empId = employeeUserId!;
  const custId = customerUserId!;

  const result = await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Pending review",
  });

  assert.equal(result.status, "SUSPENDED");

  // Verify approval_status unchanged
  const customerResult = await pool.query<{ approval_status: string }>(
    `SELECT approval_status FROM customers WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(customerResult.rows[0].approval_status, "PENDING");
});

test("integration: REJECTED customer can be suspended", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("REJECTED", "ACTIVE", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  const result = await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Rejected and suspended",
  });

  assert.equal(result.status, "SUSPENDED");

  const customerResult = await pool.query<{ approval_status: string }>(
    `SELECT approval_status FROM customers WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(customerResult.rows[0].approval_status, "REJECTED");
});

test("integration: failed operation leaves no partial updates or audit records", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  const initialStatus = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(initialStatus.rows[0].status, "ACTIVE");

  // Same-status transition should fail and leave no changes
  let threw = false;
  try {
    await updateCustomerStatus({
      customerId: custId,
      actorUserId: empId,
      status: "ACTIVE",
    });
  } catch {
    threw = true;
  }
  assert.equal(threw, true);

  // Verify no status change
  const afterStatus = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(afterStatus.rows[0].status, "ACTIVE");

  // Verify no audit record was written for the failed attempt
  const auditCount = await pool.query(
    `SELECT count(*) AS cnt FROM audit_logs WHERE entity_id = $1::bigint AND entity_type = 'CUSTOMERS'`,
    [custId]
  );
  assert.equal(parseInt(auditCount.rows[0].cnt, 10), 0);
});

test("integration: customer listing includes status and supports ACTIVE/SUSPENDED filter", async (t) => {
  const employeeUserId = await createEmployee();
  let activeCustomer: string | undefined;
  let suspendedCustomer: string | undefined;
  t.after(async () => {
    if (suspendedCustomer) await cleanup(employeeUserId, suspendedCustomer);
    if (activeCustomer) await cleanup(employeeUserId, activeCustomer);
    if (!suspendedCustomer && !activeCustomer) await cleanup(employeeUserId);
  });

  // Create multiple customers with different statuses
  activeCustomer = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  suspendedCustomer = await createCustomer("APPROVED", "SUSPENDED", employeeUserId);

  // List all customers (no filter)
  const allResult = await listCustomers({
    approval_status: null,
    status: null,
    page_size: 100,
    page: 1,
    order: "desc",
  });
  const allStatuses = new Set(allResult.items.map((i) => i.status));
  assert.ok(allStatuses.has("ACTIVE"), "ACTIVE customer should appear in unfiltered list");
  assert.ok(allStatuses.has("SUSPENDED"), "SUSPENDED customer should appear in unfiltered list");

  // List with ACTIVE filter
  const activeResult = await listCustomers({
    approval_status: null,
    status: "ACTIVE",
    page_size: 10000,
    page: 1,
    order: "desc",
  });
  assert.ok(
    activeResult.items.every((i) => i.status === "ACTIVE"),
    "All items in ACTIVE-filtered list should be ACTIVE"
  );
  assert.ok(
    activeResult.items.some((i) => i.customer_id === activeCustomer),
    "ACTIVE customer should appear in ACTIVE-filtered list"
  );

  // List with SUSPENDED filter
  const suspendedResult = await listCustomers({
    approval_status: null,
    status: "SUSPENDED",
    page_size: 10000,
    page: 1,
    order: "desc",
  });
  assert.ok(
    suspendedResult.items.every((i) => i.status === "SUSPENDED"),
    "All items in SUSPENDED-filtered list should be SUSPENDED"
  );
  assert.ok(
    suspendedResult.items.some((i) => i.customer_id === suspendedCustomer),
    "SUSPENDED customer should appear in SUSPENDED-filtered list"
  );

  // Verify COUNT and page consistency
  assert.equal(
    activeResult.pagination.total_items,
    activeResult.items.length,
    "ACTIVE filter: total_items should match items length"
  );
  assert.equal(
    suspendedResult.pagination.total_items,
    suspendedResult.items.length,
    "SUSPENDED filter: total_items should match items length"
  );
});

test("integration: existing approval_status filter and pagination still work", async (t) => {
  const employeeUserId = await createEmployee();
  let pendingCustomer: string | undefined;
  let approvedCustomer: string | undefined;
  t.after(async () => {
    if (approvedCustomer) await cleanup(employeeUserId, approvedCustomer);
    if (pendingCustomer) await cleanup(employeeUserId, pendingCustomer);
    if (!approvedCustomer && !pendingCustomer) await cleanup(employeeUserId);
  });

  pendingCustomer = await createCustomer("PENDING", "ACTIVE");
  approvedCustomer = await createCustomer("APPROVED", "ACTIVE", employeeUserId);

  // Filter by approval_status
  const pendingResult = await listCustomers({
    approval_status: "PENDING",
    status: null,
    page_size: 100,
    page: 1,
    order: "desc",
  });
  assert.ok(
    pendingResult.items.some((i) => i.customer_id === pendingCustomer),
    "PENDING customer should appear in PENDING-filtered list"
  );
  assert.ok(
    pendingResult.items.every((i) => i.approval_status === "PENDING"),
    "All PENDING-filtered items should have approval_status PENDING"
  );

  const approvedResult = await listCustomers({
    approval_status: "APPROVED",
    status: null,
    page_size: 100,
    page: 1,
    order: "desc",
  });
  assert.ok(
    approvedResult.items.some((i) => i.customer_id === approvedCustomer),
    "APPROVED customer should appear in APPROVED-filtered list"
  );
  assert.ok(
    approvedResult.items.every((i) => i.approval_status === "APPROVED"),
    "All APPROVED-filtered items should have approval_status APPROVED"
  );

  // Pagination
  const page1 = await listCustomers({
    approval_status: null,
    status: null,
    page_size: 1,
    page: 1,
    order: "desc",
  });
  assert.equal(page1.items.length, 1);
  assert.equal(page1.pagination.page_size, 1);
});

test("integration: employee can review a suspended customer's approval", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("PENDING", "SUSPENDED");
  const empId = employeeUserId!;
  const custId = customerUserId!;

  // Suspended PENDING customer can still be reviewed
  const result = await reviewCustomer({
    customerId: custId,
    employeeUserId: empId,
    approvalStatus: "APPROVED",
  });

  assert.equal(result.approval_status, "APPROVED");

  // Verify user is still suspended
  const userResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userResult.rows[0].status, "SUSPENDED");
});

test("integration: employee can deposit into ACTIVE account of suspended APPROVED customer", async (t) => {
  const employeeUserId = await createEmployee();
  const customerUserId = await createCustomer("APPROVED", "SUSPENDED", employeeUserId);
  let accountId: string | undefined;
  t.after(async () => {
    if (accountId) await cleanup(employeeUserId, customerUserId, accountId);
    else await cleanup(employeeUserId, customerUserId);
  });

  // Insert deposit fee (0.00) referencing the test employee
  const depositType = await pool.query<{ transaction_type_id: string }>(
    `SELECT transaction_type_id::text AS transaction_type_id FROM transaction_types WHERE name = 'DEPOSIT' LIMIT 1`
  );
  await pool.query(
    `INSERT INTO fees (transaction_type_id, fee_amount, updated_by_employee_id)
     VALUES ($1::bigint, 0.00, $2::bigint)
     ON CONFLICT (transaction_type_id) DO UPDATE SET fee_amount = EXCLUDED.fee_amount, updated_by_employee_id = EXCLUDED.updated_by_employee_id`,
    [depositType.rows[0].transaction_type_id, employeeUserId]
  );

  accountId = await createAccountWithEmployee(customerUserId, employeeUserId);

  // Verify account exists and is ACTIVE
  const accountResult = await pool.query<{ status: string; balance: string }>(
    `SELECT status, balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(accountResult.rows[0].status, "ACTIVE");

  // Deposit should succeed even though customer is suspended
  const depositResult = await createDeposit({
    destinationAccountId: accountId,
    amount: "500.00",
    description: "Deposit to suspended customer",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });

  assert.equal(depositResult.transaction.status, "COMPLETED");

  // Verify balance increased
  const afterResult = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(afterResult.rows[0].balance, "1500.00");
});

test("integration: suspension does not alter account balances or financial records", async (t) => {
  const employeeUserId = await createEmployee();
  const customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  let accountId: string | undefined;
  t.after(async () => {
    if (accountId) await cleanup(employeeUserId, customerUserId, accountId);
    else await cleanup(employeeUserId, customerUserId);
  });

  accountId = await createAccountWithEmployee(customerUserId, employeeUserId);

  // Record initial balance
  const beforeResult = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  const initialBalance = beforeResult.rows[0].balance;

  // Suspend the customer
  await updateCustomerStatus({
    customerId: customerUserId,
    actorUserId: employeeUserId,
    status: "SUSPENDED",
    reason: "Suspension test",
  });

  // Verify balance unchanged
  const afterResult = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(afterResult.rows[0].balance, initialBalance);

  // Verify account status unchanged
  const accountStatusResult = await pool.query<{ status: string }>(
    `SELECT status FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(accountStatusResult.rows[0].status, "ACTIVE");
});

test("integration: audit records contain correct actor, entity, and reason", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
  });

  employeeUserId = await createEmployee();
  customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;

  await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Specific audit reason",
  });

  const auditResult = await pool.query(
    `
      SELECT action, entity_type, entity_id, user_id, details
      FROM audit_logs
      WHERE entity_id = $1::bigint AND entity_type = 'CUSTOMERS' AND action = 'CUSTOMER_SUSPENDED'
      ORDER BY created_at DESC LIMIT 1
    `,
    [custId]
  );
  assert.equal(auditResult.rows.length, 1);
  const row = auditResult.rows[0];
  assert.equal(row.action, "CUSTOMER_SUSPENDED");
  assert.equal(row.entity_type, "CUSTOMERS");
  assert.equal(row.entity_id, custId);
  assert.equal(row.user_id, empId);
  const details = row.details as Record<string, unknown>;
  assert.equal(details.reason, "Specific audit reason");
  assert.equal(details.previous_status, "ACTIVE");
  assert.equal(details.new_status, "SUSPENDED");
  assert.equal(details.updated_by_employee_id, empId);
});

// --- Gap-filling helpers for HTTP-level authorization tests ---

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

async function httpRequest(
  method: string,
  path: string,
  token?: string,
  body?: unknown,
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
      if (body) req.write(JSON.stringify(body));
      req.end();
    });
  });
}

// --- Gap-filling tests ---

test("integration: ADMIN receives 403 on customer status update", async (t) => {
  let adminUserId: string | undefined;
  let customerUserId: string | undefined;
  let adminToken: string | undefined;
  t.after(async () => {
    if (adminUserId && customerUserId) await cleanup(adminUserId, customerUserId);
    else if (adminUserId) await cleanup(adminUserId);
    else if (customerUserId) await cleanup(customerUserId);
  });

  const adminRes = await createAuthenticatedUser("ADMIN", "ACTIVE");
  adminUserId = adminRes.userId;
  adminToken = adminRes.token;
  const customerRes = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  customerUserId = customerRes.userId;
  const custId = customerUserId!;

  const res = await httpRequest(
    "PATCH",
    `/api/customers/${custId}/status`,
    adminToken!,
    { status: "SUSPENDED", reason: "Admin attempt" },
  );
  assert.equal(res.statusCode, 403);

  // Verify customer status unchanged
  const userResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userResult.rows[0].status, "ACTIVE");
});

test("integration: CUSTOMER receives 403 on customer status update", async (t) => {
  let customerActorUserId: string | undefined;
  let targetCustomerUserId: string | undefined;
  let customerActorToken: string | undefined;
  t.after(async () => {
    if (customerActorUserId && targetCustomerUserId) await cleanup(customerActorUserId, targetCustomerUserId);
    else if (customerActorUserId) await cleanup(customerActorUserId);
    else if (targetCustomerUserId) await cleanup(targetCustomerUserId);
  });

  const actorRes = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  customerActorUserId = actorRes.userId;
  customerActorToken = actorRes.token;
  const targetRes = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  targetCustomerUserId = targetRes.userId;
  const targetId = targetCustomerUserId!;

  const res = await httpRequest(
    "PATCH",
    `/api/customers/${targetId}/status`,
    customerActorToken!,
    { status: "SUSPENDED", reason: "Customer attempt" },
  );
  assert.equal(res.statusCode, 403);

  // Verify target customer status unchanged
  const userResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [targetId]
  );
  assert.equal(userResult.rows[0].status, "ACTIVE");
});

test("integration: old token cannot access protected endpoints after suspension", async (t) => {
  let customerUserId: string | undefined;
  let employeeUserId: string | undefined;
  let oldToken: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId);
    else if (customerUserId) await cleanup(customerUserId);
  });

  const customerRes = await createAuthenticatedUser("CUSTOMER", "ACTIVE");
  customerUserId = customerRes.userId;
  oldToken = customerRes.token;
  const custId = customerUserId!;

  // Suspend the customer via an employee
  const employeeRes = await createAuthenticatedUser("EMPLOYEE", "ACTIVE");
  employeeUserId = employeeRes.userId;
  const empId = employeeUserId!;

  await updateCustomerStatus({
    customerId: custId,
    actorUserId: empId,
    status: "SUSPENDED",
    reason: "Suspend to invalidate old token",
  });

  // Old token should be rejected (session deleted by suspension)
  const res = await httpRequest("GET", `/api/customers/${custId}`, oldToken!);
  assert.equal(res.statusCode, 401);
});

test("integration: withdrawal from suspended customer's account is blocked", async (t) => {
  const employeeUserId = await createEmployee();
  const customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  let accountId: string | undefined;
  t.after(async () => {
    if (accountId) await cleanup(employeeUserId, customerUserId, accountId);
    else await cleanup(employeeUserId, customerUserId);
  });

  accountId = await createAccountWithEmployee(customerUserId, employeeUserId);

  // Insert withdrawal fee
  const withdrawalType = await pool.query<{ transaction_type_id: string }>(
    `SELECT transaction_type_id::text AS transaction_type_id FROM transaction_types WHERE name = 'WITHDRAWAL' LIMIT 1`
  );
  await pool.query(
    `INSERT INTO fees (transaction_type_id, fee_amount, updated_by_employee_id)
     VALUES ($1::bigint, 0.00, $2::bigint)
     ON CONFLICT (transaction_type_id) DO UPDATE SET fee_amount = EXCLUDED.fee_amount, updated_by_employee_id = EXCLUDED.updated_by_employee_id`,
    [withdrawalType.rows[0].transaction_type_id, employeeUserId]
  );

  // Suspend the customer
  await updateCustomerStatus({
    customerId: customerUserId,
    actorUserId: employeeUserId,
    status: "SUSPENDED",
    reason: "Suspend before withdrawal",
  });

  // Withdrawal should be blocked because account owner is not ACTIVE
  let threw = false;
  try {
    await createWithdrawal({
      sourceAccountId: accountId,
      amount: "100.00",
      description: "Blocked withdrawal",
      idempotencyKey: randomUUID(),
      employeeUserId,
    });
  } catch (error) {
    threw = true;
    assert.equal((error as { statusCode?: number }).statusCode, 409);
  }
  assert.equal(threw, true, "Expected ConflictError for withdrawal from suspended customer's account");

  // Verify balance unchanged
  const balanceResult = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(balanceResult.rows[0].balance, "1000.00");
});

test("integration: suspended customer cannot initiate transfers", async (t) => {
  const employeeUserId = await createEmployee();
  const initiatorUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  const recipientUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  let sourceAccountId: string | undefined;
  let destAccountId: string | undefined;
  t.after(async () => {
    if (destAccountId) await cleanup(employeeUserId, recipientUserId, destAccountId);
    if (sourceAccountId) await cleanup(employeeUserId, initiatorUserId, sourceAccountId);
    else await cleanup(employeeUserId, initiatorUserId);
  });

  sourceAccountId = await createAccountWithEmployee(initiatorUserId, employeeUserId);
  destAccountId = await createAccountWithEmployee(recipientUserId, employeeUserId);

  // Insert transfer fee
  const transferType = await pool.query<{ transaction_type_id: string }>(
    `SELECT transaction_type_id::text AS transaction_type_id FROM transaction_types WHERE name = 'TRANSFER' LIMIT 1`
  );
  await pool.query(
    `INSERT INTO fees (transaction_type_id, fee_amount, updated_by_employee_id)
     VALUES ($1::bigint, 0.00, $2::bigint)
     ON CONFLICT (transaction_type_id) DO UPDATE SET fee_amount = EXCLUDED.fee_amount, updated_by_employee_id = EXCLUDED.updated_by_employee_id`,
    [transferType.rows[0].transaction_type_id, employeeUserId]
  );

  // Suspend the initiator
  await updateCustomerStatus({
    customerId: initiatorUserId,
    actorUserId: employeeUserId,
    status: "SUSPENDED",
    reason: "Suspend before transfer",
  });

  // Transfer should be blocked because initiator is suspended
  let threw = false;
  try {
    await createTransfer({
      sourceAccountId,
      destinationAccountId: destAccountId,
      amount: "100.00",
      amountMode: "RECIPIENT_AMOUNT",
      description: "Blocked transfer",
      idempotencyKey: randomUUID(),
      customerUserId: initiatorUserId,
    });
  } catch (error) {
    threw = true;
    assert.equal((error as { statusCode?: number }).statusCode, 403);
  }
  assert.equal(threw, true, "Expected ForbiddenError for transfer by suspended customer");
});

test("integration: status and approval_status filters work together", async (t) => {
  const employeeUserId = await createEmployee();
  let pendingActiveCustomer: string | undefined;
  let approvedSuspendedCustomer: string | undefined;
  t.after(async () => {
    if (approvedSuspendedCustomer) await cleanup(employeeUserId, approvedSuspendedCustomer);
    if (pendingActiveCustomer) await cleanup(employeeUserId, pendingActiveCustomer);
    if (!approvedSuspendedCustomer && !pendingActiveCustomer) await cleanup(employeeUserId);
  });

  pendingActiveCustomer = await createCustomer("PENDING", "ACTIVE", employeeUserId);
  approvedSuspendedCustomer = await createCustomer("APPROVED", "SUSPENDED", employeeUserId);

  // Combined filter: approval_status=PENDING AND status=ACTIVE
  const combinedResult = await listCustomers({
    approval_status: "PENDING",
    status: "ACTIVE",
    page_size: 10000,
    page: 1,
    order: "desc",
  });
  assert.ok(
    combinedResult.items.some((i) => i.customer_id === pendingActiveCustomer),
    "PENDING+ACTIVE customer should appear in combined-filtered list"
  );
  assert.ok(
    combinedResult.items.every((i) => i.approval_status === "PENDING" && i.status === "ACTIVE"),
    "All combined-filtered items should match both filters"
  );
  assert.equal(
    combinedResult.pagination.total_items,
    combinedResult.items.length,
    "Combined filter: total_items should match items length"
  );

  // Combined filter: approval_status=APPROVED AND status=SUSPENDED
  const combinedResult2 = await listCustomers({
    approval_status: "APPROVED",
    status: "SUSPENDED",
    page_size: 10000,
    page: 1,
    order: "desc",
  });
  assert.ok(
    combinedResult2.items.some((i) => i.customer_id === approvedSuspendedCustomer),
    "APPROVED+SUSPENDED customer should appear in combined-filtered list"
  );
  assert.ok(
    combinedResult2.items.every((i) => i.approval_status === "APPROVED" && i.status === "SUSPENDED"),
    "All combined-filtered items should match both filters"
  );
  assert.equal(
    combinedResult2.pagination.total_items,
    combinedResult2.items.length,
    "Combined filter: total_items should match items length"
  );
});

test("integration: suspension/reactivation does not modify financial records", async (t) => {
  const employeeUserId = await createEmployee();
  const customerUserId = await createCustomer("APPROVED", "ACTIVE", employeeUserId);
  let accountId: string | undefined;
  t.after(async () => {
    if (accountId) await cleanup(employeeUserId, customerUserId, accountId);
    else await cleanup(employeeUserId, customerUserId);
  });

  accountId = await createAccountWithEmployee(customerUserId, employeeUserId);

  // Insert deposit fee
  const depositType = await pool.query<{ transaction_type_id: string }>(
    `SELECT transaction_type_id::text AS transaction_type_id FROM transaction_types WHERE name = 'DEPOSIT' LIMIT 1`
  );
  await pool.query(
    `INSERT INTO fees (transaction_type_id, fee_amount, updated_by_employee_id)
     VALUES ($1::bigint, 0.00, $2::bigint)
     ON CONFLICT (transaction_type_id) DO UPDATE SET fee_amount = EXCLUDED.fee_amount, updated_by_employee_id = EXCLUDED.updated_by_employee_id`,
    [depositType.rows[0].transaction_type_id, employeeUserId]
  );

  // Create a deposit (creates transaction + journal entries)
  const depositResult = await createDeposit({
    destinationAccountId: accountId,
    amount: "500.00",
    description: "Financial integrity test deposit",
    idempotencyKey: randomUUID(),
    employeeUserId,
  });
  assert.equal(depositResult.transaction.status, "COMPLETED");

  // Record counts before suspension
  const beforeTx = await pool.query(`SELECT count(*) AS cnt FROM transactions`);
  const beforeJe = await pool.query(`SELECT count(*) AS cnt FROM journal_entries`);
  const beforeJel = await pool.query(`SELECT count(*) AS cnt FROM journal_entry_lines`);
  const beforeBeneficiaries = await pool.query(
    `SELECT count(*) AS cnt FROM beneficiaries WHERE customer_id = $1::bigint`,
    [customerUserId]
  );
  const beforeBalance = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );

  // Suspend the customer
  await updateCustomerStatus({
    customerId: customerUserId,
    actorUserId: employeeUserId,
    status: "SUSPENDED",
    reason: "Financial integrity test",
  });

  // Reactivate the customer
  await updateCustomerStatus({
    customerId: customerUserId,
    actorUserId: employeeUserId,
    status: "ACTIVE",
  });

  // Verify balance unchanged
  const afterBalance = await pool.query<{ balance: string }>(
    `SELECT balance::text AS balance FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(afterBalance.rows[0].balance, beforeBalance.rows[0].balance);

  // Verify account status unchanged
  const accountStatus = await pool.query<{ status: string }>(
    `SELECT status FROM bank_accounts WHERE account_id = $1::bigint`,
    [accountId]
  );
  assert.equal(accountStatus.rows[0].status, "ACTIVE");

  // Verify no new transactions, journal entries, or journal entry lines were added
  const afterTx = await pool.query(`SELECT count(*) AS cnt FROM transactions`);
  const afterJe = await pool.query(`SELECT count(*) AS cnt FROM journal_entries`);
  const afterJel = await pool.query(`SELECT count(*) AS cnt FROM journal_entry_lines`);
  assert.equal(afterTx.rows[0].cnt, beforeTx.rows[0].cnt);
  assert.equal(afterJe.rows[0].cnt, beforeJe.rows[0].cnt);
  assert.equal(afterJel.rows[0].cnt, beforeJel.rows[0].cnt);

  // Verify beneficiaries unchanged
  const afterBeneficiaries = await pool.query(
    `SELECT count(*) AS cnt FROM beneficiaries WHERE customer_id = $1::bigint`,
    [customerUserId]
  );
  assert.equal(
    afterBeneficiaries.rows[0].cnt,
    beforeBeneficiaries.rows[0].cnt,
    "Beneficiary count should be unchanged after suspension/reactivation"
  );
});

test.after(async () => {
  await pool.end();
});

