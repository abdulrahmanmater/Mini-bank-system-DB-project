import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "crypto";
import { Pool, PoolClient } from "pg";

process.env.NODE_ENV = "test";
process.env.DB_NAME = "mini_bank_system_test";

import pool from "../../src/config/database";
import { createBankAccount } from "../../src/repositories/accounts.repository";
import { updateCustomerStatus } from "../../src/repositories/customers.repository";
import { hashPassword } from "../../src/utils/password";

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
      ["Concurrency Test Employee", `emp-conc-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`]
    );
    const userId = userResult.rows[0].user_id;

    await client.query(
      `
        INSERT INTO employees (user_id, employee_number, job_title, hire_date)
        VALUES ($1::bigint, $2, $3, $4::date)
      `,
      [userId, `EMP-CONC-${randomUUID().slice(0, 8)}`, "Concurrency Teller", "2026-01-01"]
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

async function createApprovedActiveCustomer(employeeUserId: string): Promise<string> {
  const passwordHash = await hashPassword("testpass123");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userResult = await client.query<{ user_id: string }>(
      `
        INSERT INTO users (full_name, email, password_hash, phone, role, status)
        VALUES ($1, $2, $3, $4, 'CUSTOMER', 'ACTIVE')
        RETURNING user_id::text AS user_id
      `,
      ["Concurrency Test Customer", `cust-conc-${randomUUID()}@integration.test`, passwordHash, `1${Math.floor(Math.random() * 9000000000).toString().padStart(10, "0")}`]
    );
    const userId = userResult.rows[0].user_id;

    await client.query(
      `
        INSERT INTO customers (user_id, national_id, date_of_birth, address, approval_status, reviewed_by, reviewed_at)
        VALUES ($1::bigint, $2, $3::date, $4, 'APPROVED', $5::bigint, $6::timestamptz)
      `,
      [userId, `NID-CONC-${randomUUID().slice(0, 8)}`, "2000-01-01", "Concurrency Address", employeeUserId, new Date().toISOString()]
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

async function getAccountTypeId(): Promise<string> {
  const result = await pool.query<{ account_type_id: string }>(
    `SELECT account_type_id::text AS account_type_id FROM account_types WHERE name = 'SAVINGS' LIMIT 1`
  );
  return result.rows[0].account_type_id;
}

async function cleanup(employeeUserId: string, customerUserId: string): Promise<void> {
  const client = await pool.connect();
  try {
    const errors: Error[] = [];
    const deletions: Array<Promise<unknown>> = [];

    deletions.push(client.query(`DELETE FROM audit_logs WHERE user_id = ANY($1::bigint[]) OR (entity_type = 'CUSTOMERS' AND entity_id = ANY($1::bigint[]))`, [[employeeUserId, customerUserId]]));
    deletions.push(client.query(`DELETE FROM sessions WHERE user_id = ANY($1::bigint[])`, [[employeeUserId, customerUserId]]));
    deletions.push(client.query(`DELETE FROM bank_accounts WHERE customer_id = $1::bigint`, [customerUserId]));
    deletions.push(client.query(`DELETE FROM customers WHERE user_id = $1::bigint`, [customerUserId]));
    deletions.push(client.query(`DELETE FROM employees WHERE user_id = $1::bigint`, [employeeUserId]));
    deletions.push(client.query(`DELETE FROM users WHERE user_id = ANY($1::bigint[])`, [[employeeUserId, customerUserId]]));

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
    client.release();
  }
}

test("integration: race condition - suspension wins when it acquires user lock first", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId, "");
  });

  employeeUserId = await createEmployee();
  customerUserId = await createApprovedActiveCustomer(employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;
  const accountTypeId = await getAccountTypeId();

  const accountOpened = { value: false };
  const accountOpenError = { value: null as Error | null };
  const suspensionCompleted = { value: false };
  const suspensionError = { value: null as Error | null };

  const barrierClient = await pool.connect();
  try {
    await barrierClient.query("BEGIN");

    const userLockResult = await barrierClient.query(
      `SELECT 1 FROM users u WHERE u.user_id = $1::bigint FOR UPDATE OF u`,
      [custId]
    );
    assert.equal(userLockResult.rowCount, 1);

    const customerLockResult = await barrierClient.query(
      `SELECT 1 FROM customers c WHERE c.user_id = $1::bigint FOR UPDATE OF c`,
      [custId]
    );
    assert.equal(customerLockResult.rowCount, 1);

    const suspensionPromise = (async () => {
      try {
        await updateCustomerStatus({
          customerId: custId,
          actorUserId: empId,
          status: "SUSPENDED",
          reason: "Concurrency test suspension",
        });
        suspensionCompleted.value = true;
      } catch (err) {
        suspensionError.value = err instanceof Error ? err : new Error(String(err));
      }
    })();

    await new Promise((resolve) => setTimeout(resolve, 100));

    const accountOpenPromise = (async () => {
      try {
        await createBankAccount({
          customerId: custId,
          accountTypeId,
          employeeUserId: empId,
          generateAccountNumber: () => "1" + Math.floor(Math.random() * 100000000000000).toString().padStart(14, "0"),
        });
        accountOpened.value = true;
      } catch (err) {
        accountOpenError.value = err instanceof Error ? err : new Error(String(err));
      }
    })();

    await barrierClient.query("COMMIT");

    await Promise.all([suspensionPromise, accountOpenPromise]);
  } finally {
    barrierClient.release();
  }

  assert.equal(suspensionCompleted.value, true, "Suspension should succeed");
  assert.equal(suspensionError.value, null, "Suspension should not error");

  assert.equal(accountOpened.value, false, "Account opening should not succeed");
  assert.ok(accountOpenError.value, "Account opening should error");
  assert.ok(accountOpenError.value!.message.includes("suspended") || accountOpenError.value!.message.includes("SUSPENDED"), "Error should indicate customer is suspended");

  const userStatusResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userStatusResult.rows[0].status, "SUSPENDED", "User status should be SUSPENDED");

  const accountCountResult = await pool.query(
    `SELECT count(*) AS cnt FROM bank_accounts WHERE customer_id = $1::bigint`,
    [custId]
  );
  assert.equal(parseInt(accountCountResult.rows[0].cnt, 10), 0, "No account should be created");

  // Since no account was created, there can be no ACCOUNT_OPENED audit record (which uses account_id as entity_id)
});

test("integration: race condition - account opening wins when it acquires user lock first", async (t) => {
  let employeeUserId: string | undefined;
  let customerUserId: string | undefined;
  t.after(async () => {
    if (employeeUserId && customerUserId) await cleanup(employeeUserId, customerUserId);
    else if (employeeUserId) await cleanup(employeeUserId, "");
  });

  employeeUserId = await createEmployee();
  customerUserId = await createApprovedActiveCustomer(employeeUserId);
  const empId = employeeUserId!;
  const custId = customerUserId!;
  const accountTypeId = await getAccountTypeId();

  const accountOpened = { value: false };
  const accountOpenError = { value: null as Error | null };
  const suspensionCompleted = { value: false };
  const suspensionError = { value: null as Error | null };

  const barrierClient = await pool.connect();
  try {
    await barrierClient.query("BEGIN");

    const userLockResult = await barrierClient.query(
      `SELECT 1 FROM users u WHERE u.user_id = $1::bigint FOR UPDATE OF u`,
      [custId]
    );
    assert.equal(userLockResult.rowCount, 1);

    const customerLockResult = await barrierClient.query(
      `SELECT 1 FROM customers c WHERE c.user_id = $1::bigint FOR UPDATE OF c`,
      [custId]
    );
    assert.equal(customerLockResult.rowCount, 1);

    const accountOpenPromise = (async () => {
      try {
        await createBankAccount({
          customerId: custId,
          accountTypeId,
          employeeUserId: empId,
          generateAccountNumber: () => "1" + Math.floor(Math.random() * 100000000000000).toString().padStart(14, "0"),
        });
        accountOpened.value = true;
      } catch (err) {
        accountOpenError.value = err instanceof Error ? err : new Error(String(err));
      }
    })();

    await new Promise((resolve) => setTimeout(resolve, 100));

    const suspensionPromise = (async () => {
      try {
        await updateCustomerStatus({
          customerId: custId,
          actorUserId: empId,
          status: "SUSPENDED",
          reason: "Concurrency test suspension",
        });
        suspensionCompleted.value = true;
      } catch (err) {
        suspensionError.value = err instanceof Error ? err : new Error(String(err));
      }
    })();

    await barrierClient.query("COMMIT");

    await Promise.all([accountOpenPromise, suspensionPromise]);
  } finally {
    barrierClient.release();
  }

  assert.equal(accountOpened.value, true, "Account opening should succeed");
  assert.equal(accountOpenError.value, null, "Account opening should not error");

  assert.equal(suspensionCompleted.value, true, "Suspension should succeed after account is opened");
  assert.equal(suspensionError.value, null, "Suspension should not error");

  const userStatusResult = await pool.query<{ status: string }>(
    `SELECT status FROM users WHERE user_id = $1::bigint`,
    [custId]
  );
  assert.equal(userStatusResult.rows[0].status, "SUSPENDED", "User status should be SUSPENDED after suspension");

  const accountResult = await pool.query<{ account_id: string }>(
    `SELECT account_id::text AS account_id FROM bank_accounts WHERE customer_id = $1::bigint`,
    [custId]
  );
  assert.equal(accountResult.rows.length, 1, "One account should exist");
  const accountId = accountResult.rows[0].account_id;

  const auditResult = await pool.query(
    `SELECT action FROM audit_logs WHERE entity_id = $1::bigint AND entity_type = 'BANK_ACCOUNTS' AND action = 'ACCOUNT_OPENED'`,
    [accountId]
  );
  assert.equal(auditResult.rows.length, 1, "ACCOUNT_OPENED audit record should exist");
});

test.after(async () => {
  await pool.end();
});