import { DatabaseError, type PoolClient } from "pg";

import pool from "../config/database";
import { AccountStatus } from "../constants/status";
import { ConflictError } from "../errors/conflict-error";
import { ForbiddenError } from "../errors/forbidden-error";
import { InternalServerError } from "../errors/internal-server-error";
import { NotFoundError } from "../errors/not-found-error";

const MAX_ACCOUNT_NUMBER_ATTEMPTS = 5;

export interface AccountTypeSummary {
  account_type_id: string;
  name: string;
}

export interface AccountListItem {
  account_id: string;
  account_number: string;
  customer_id: string;
  account_type: AccountTypeSummary;
  balance: string;
  status: AccountStatus;
  opened_at: Date;
  closed_at: Date | null;
}

export interface CreatedAccountRecord extends AccountListItem {
  opened_by_employee_id: string;
}

export interface CreateAccountRepositoryInput {
  customerId: string;
  accountTypeId: string;
  employeeUserId: string;
  generateAccountNumber: () => string;
}

export interface ListAccountsRepositoryInput {
  customerId: string | null;
  status: AccountStatus | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

export interface UpdateAccountStatusRepositoryInput {
  accountId: string;
  status: AccountStatus;
  employeeUserId: string;
}

interface LockedCustomerRow {
  customer_id: string;
  approval_status: "PENDING" | "APPROVED" | "REJECTED";
  user_status: "ACTIVE" | "SUSPENDED";
}

interface LockedUserRow {
  user_id: string;
  status: "ACTIVE" | "SUSPENDED";
}

interface AccountTypeRow {
  account_type_id: string;
  name: string;
}

interface InsertedAccountRow {
  account_id: string;
  account_number: string;
  customer_id: string;
  account_type_id: string;
  opened_by_employee_id: string;
  balance: string;
  status: AccountStatus;
  opened_at: Date;
  closed_at: Date | null;
}

interface AccountQueryRow {
  account_id: string;
  account_number: string;
  customer_id: string;
  account_type_id: string;
  account_type_name: string;
  balance: string;
  status: AccountStatus;
  opened_at: Date;
  closed_at: Date | null;
}

interface AccountCountRow {
  total_items: number;
}

interface LockedAccountRow extends AccountQueryRow {
  is_zero_balance: boolean;
}

interface UpdatedAccountRow {
  account_id: string;
  account_number: string;
  customer_id: string;
  account_type_id: string;
  balance: string;
  status: AccountStatus;
  opened_at: Date;
  closed_at: Date | null;
  action_at: Date;
}

type AccountStatusAuditAction =
  | "ACCOUNT_FROZEN"
  | "ACCOUNT_ACTIVATED"
  | "ACCOUNT_CLOSED";

const ALLOWED_STATUS_TRANSITIONS: Partial<
  Record<
    AccountStatus,
    Partial<Record<AccountStatus, AccountStatusAuditAction>>
  >
> = {
  [AccountStatus.ACTIVE]: {
    [AccountStatus.FROZEN]: "ACCOUNT_FROZEN",
    [AccountStatus.CLOSED]: "ACCOUNT_CLOSED",
  },
  [AccountStatus.FROZEN]: {
    [AccountStatus.ACTIVE]: "ACCOUNT_ACTIVATED",
    [AccountStatus.CLOSED]: "ACCOUNT_CLOSED",
  },
};

const resolveStatusTransitionAuditAction = (
  currentStatus: AccountStatus,
  targetStatus: AccountStatus,
): AccountStatusAuditAction => {
  if (currentStatus === AccountStatus.CLOSED) {
    throw new ConflictError("Closed bank account status cannot be changed");
  }

  if (currentStatus === targetStatus) {
    throw new ConflictError(`Bank account is already ${targetStatus}`);
  }

  const auditAction = ALLOWED_STATUS_TRANSITIONS[currentStatus]?.[targetStatus];
  if (!auditAction) {
    throw new ConflictError(
      `Invalid account status transition from ${currentStatus} to ${targetStatus}`,
    );
  }

  return auditAction;
};

const findEmployeeIdOrThrow = async (
  client: PoolClient,
  employeeUserId: string,
): Promise<string> => {
  const employeeResult = await client.query<{ employee_id: string }>(
    `
      SELECT user_id::text AS employee_id
      FROM employees
      WHERE user_id = $1::bigint
      LIMIT 1
    `,
    [employeeUserId],
  );

  const employee = employeeResult.rows[0];
  if (!employee) {
    throw new ForbiddenError("Employee profile not found");
  }

  return employee.employee_id;
};

const mapAccountQueryRow = (row: AccountQueryRow): AccountListItem => ({
  account_id: row.account_id,
  account_number: row.account_number,
  customer_id: row.customer_id,
  account_type: {
    account_type_id: row.account_type_id,
    name: row.account_type_name,
  },
  balance: row.balance,
  status: row.status,
  opened_at: row.opened_at,
  closed_at: row.closed_at,
});

export const createBankAccount = async (
  input: CreateAccountRepositoryInput,
): Promise<CreatedAccountRecord> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const userLockResult = await client.query<LockedUserRow>(
      `
        SELECT
          u.user_id::text AS user_id,
          u.status
        FROM users AS u
        WHERE u.user_id = $1::bigint
        FOR UPDATE OF u
        LIMIT 1
      `,
      [input.customerId],
    );

    const userLock = userLockResult.rows[0];
    if (!userLock) {
      throw new NotFoundError("Customer not found");
    }

    if (userLock.status !== "ACTIVE") {
      throw new ConflictError(
        "Cannot open a bank account for a suspended customer",
      );
    }

    const customerLockResult = await client.query<LockedCustomerRow>(
      `
        SELECT
          c.user_id::text AS customer_id,
          c.approval_status
        FROM customers AS c
        WHERE c.user_id = $1::bigint
        FOR UPDATE OF c
        LIMIT 1
      `,
      [input.customerId],
    );

    const customerLock = customerLockResult.rows[0];
    if (!customerLock) {
      throw new NotFoundError("Customer not found");
    }

    if (customerLock.approval_status !== "APPROVED") {
      throw new ConflictError(
        "Customer must be approved before opening a bank account",
      );
    }

    const accountTypeResult = await client.query<AccountTypeRow>(
      `
        SELECT
          account_type_id::text AS account_type_id,
          name
        FROM account_types
        WHERE account_type_id = $1::bigint
        LIMIT 1
      `,
      [input.accountTypeId],
    );

    const accountType = accountTypeResult.rows[0];
    if (!accountType) {
      throw new NotFoundError("Account type not found");
    }

    const employeeId = await findEmployeeIdOrThrow(
      client,
      input.employeeUserId,
    );

    const existingNonClosedResult = await client.query(
      `
        SELECT 1
        FROM bank_accounts
        WHERE customer_id = $1::bigint
          AND status <> 'CLOSED'
        LIMIT 1
      `,
      [input.customerId],
    );

    if (existingNonClosedResult.rows.length > 0) {
      throw new ConflictError("Customer already has a non-closed bank account");
    }

    let insertedAccount: InsertedAccountRow | null = null;

    for (
      let attempt = 1;
      attempt <= MAX_ACCOUNT_NUMBER_ATTEMPTS;
      attempt += 1
    ) {
      const accountNumber = input.generateAccountNumber();

      await client.query("SAVEPOINT insert_bank_account");

      try {
        const insertResult = await client.query<InsertedAccountRow>(
          `
            INSERT INTO bank_accounts (
              account_number,
              customer_id,
              account_type_id,
              opened_by_employee_id
            )
            VALUES ($1, $2::bigint, $3::bigint, $4::bigint)
            RETURNING
              account_id::text AS account_id,
              account_number,
              customer_id::text AS customer_id,
              account_type_id::text AS account_type_id,
              opened_by_employee_id::text AS opened_by_employee_id,
              balance::text AS balance,
              status,
              opened_at,
              closed_at
          `,
          [
            accountNumber,
            customerLock.customer_id,
            accountType.account_type_id,
            employeeId,
          ],
        );

        await client.query("RELEASE SAVEPOINT insert_bank_account");
        insertedAccount = insertResult.rows[0];
        break;
      } catch (error) {
        if (error instanceof DatabaseError && error.code === "23505") {
          if (error.constraint === "bank_accounts_account_number_key") {
            await client.query("ROLLBACK TO SAVEPOINT insert_bank_account");

            if (attempt === MAX_ACCOUNT_NUMBER_ATTEMPTS) {
              throw new InternalServerError(
                "Failed to generate a unique account number",
              );
            }

            continue;
          }

          if (
            error.constraint === "uq_bank_accounts_one_nonclosed_per_customer"
          ) {
            throw new ConflictError(
              "Customer already has a non-closed bank account",
            );
          }
        }

        throw error;
      }
    }

    if (!insertedAccount) {
      throw new InternalServerError(
        "Failed to generate a unique account number",
      );
    }

    const details = {
      account_id: insertedAccount.account_id,
      account_number: insertedAccount.account_number,
      customer_id: insertedAccount.customer_id,
      account_type_id: insertedAccount.account_type_id,
      account_type_name: accountType.name,
      opened_by_employee_id: insertedAccount.opened_by_employee_id,
      initial_status: insertedAccount.status,
      initial_balance: insertedAccount.balance,
      opened_at: insertedAccount.opened_at,
    };

    await client.query(
      `
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details
        )
        VALUES (
          $1::bigint,
          'ACCOUNT_OPENED',
          'BANK_ACCOUNTS',
          $2::bigint,
          $3::jsonb
        )
      `,
      [employeeId, insertedAccount.account_id, JSON.stringify(details)],
    );

    await client.query("COMMIT");

    return {
      account_id: insertedAccount.account_id,
      account_number: insertedAccount.account_number,
      customer_id: insertedAccount.customer_id,
      account_type: {
        account_type_id: accountType.account_type_id,
        name: accountType.name,
      },
      opened_by_employee_id: insertedAccount.opened_by_employee_id,
      balance: insertedAccount.balance,
      status: insertedAccount.status,
      opened_at: insertedAccount.opened_at,
      closed_at: insertedAccount.closed_at,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original transaction error.
    }
    throw error;
  } finally {
    client.release();
  }
};

export const listBankAccounts = async (
  input: ListAccountsRepositoryInput,
): Promise<{ items: AccountListItem[]; totalItems: number }> => {
  const countResult = await pool.query<AccountCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM bank_accounts AS ba
      INNER JOIN account_types AS at ON at.account_type_id = ba.account_type_id
      WHERE ($1::bigint IS NULL OR ba.customer_id = $1::bigint)
        AND ($2::account_status IS NULL OR ba.status = $2::account_status)
    `,
    [input.customerId, input.status],
  );

  const itemsResult = await pool.query<AccountQueryRow>(
    `
      SELECT
        ba.account_id::text AS account_id,
        ba.account_number,
        ba.customer_id::text AS customer_id,
        ba.account_type_id::text AS account_type_id,
        at.name AS account_type_name,
        ba.balance::text AS balance,
        ba.status,
        ba.opened_at,
        ba.closed_at
      FROM bank_accounts AS ba
      INNER JOIN account_types AS at ON at.account_type_id = ba.account_type_id
      WHERE ($1::bigint IS NULL OR ba.customer_id = $1::bigint)
        AND ($2::account_status IS NULL OR ba.status = $2::account_status)
      ORDER BY
        CASE WHEN $5 = 'asc' THEN ba.opened_at END ASC,
        CASE WHEN $5 = 'asc' THEN ba.account_id END ASC,
        CASE WHEN $5 = 'desc' THEN ba.opened_at END DESC,
        CASE WHEN $5 = 'desc' THEN ba.account_id END DESC
      LIMIT $3 OFFSET $4
    `,
    [input.customerId, input.status, input.limit, input.offset, input.order],
  );

  return {
    items: itemsResult.rows.map(mapAccountQueryRow),
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const findBankAccountById = async (
  accountId: string,
): Promise<AccountListItem | null> => {
  const result = await pool.query<AccountQueryRow>(
    `
      SELECT
        ba.account_id::text AS account_id,
        ba.account_number,
        ba.customer_id::text AS customer_id,
        ba.account_type_id::text AS account_type_id,
        at.name AS account_type_name,
        ba.balance::text AS balance,
        ba.status,
        ba.opened_at,
        ba.closed_at
      FROM bank_accounts AS ba
      INNER JOIN account_types AS at ON at.account_type_id = ba.account_type_id
      WHERE ba.account_id = $1::bigint
      LIMIT 1
    `,
    [accountId],
  );

  const row = result.rows[0];
  return row ? mapAccountQueryRow(row) : null;
};

export const updateBankAccountStatus = async (
  input: UpdateAccountStatusRepositoryInput,
): Promise<AccountListItem> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const accountResult = await client.query<LockedAccountRow>(
      `
        SELECT
          ba.account_id::text AS account_id,
          ba.account_number,
          ba.customer_id::text AS customer_id,
          ba.account_type_id::text AS account_type_id,
          at.name AS account_type_name,
          ba.balance::text AS balance,
          (ba.balance = 0) AS is_zero_balance,
          ba.status,
          ba.opened_at,
          ba.closed_at
        FROM bank_accounts AS ba
        INNER JOIN account_types AS at ON at.account_type_id = ba.account_type_id
        WHERE ba.account_id = $1::bigint
        FOR UPDATE OF ba
      `,
      [input.accountId],
    );

    const account = accountResult.rows[0];
    if (!account) {
      throw new NotFoundError("Bank account not found");
    }

    const auditAction = resolveStatusTransitionAuditAction(
      account.status,
      input.status,
    );

    if (input.status === AccountStatus.CLOSED) {
      if (!account.is_zero_balance) {
        throw new ConflictError(
          "Cannot close a bank account with a non-zero balance",
        );
      }

      const pendingTxResult = await client.query(
        `
          SELECT 1
          FROM transactions
          WHERE status = 'PENDING'
            AND (
              source_account_id = $1::bigint
              OR destination_account_id = $1::bigint
            )
          LIMIT 1
        `,
        [account.account_id],
      );

      if (pendingTxResult.rows.length > 0) {
        throw new ConflictError(
          "Cannot close a bank account with pending transactions",
        );
      }
    }

    const employeeId = await findEmployeeIdOrThrow(
      client,
      input.employeeUserId,
    );

    const updateResult = await client.query<UpdatedAccountRow>(
      `
        UPDATE bank_accounts
        SET
          status = $1::account_status,
          closed_at = CASE
            WHEN $1::account_status = 'CLOSED' THEN CURRENT_TIMESTAMP
            ELSE NULL
          END
        WHERE account_id = $2::bigint
        RETURNING
          account_id::text AS account_id,
          account_number,
          customer_id::text AS customer_id,
          account_type_id::text AS account_type_id,
          balance::text AS balance,
          status,
          opened_at,
          closed_at,
          CURRENT_TIMESTAMP AS action_at
      `,
      [input.status, account.account_id],
    );

    const updatedAccount = updateResult.rows[0];

    const details = {
      account_id: updatedAccount.account_id,
      account_number: updatedAccount.account_number,
      previous_status: account.status,
      new_status: updatedAccount.status,
      updated_by_employee_id: employeeId,
      updated_at: updatedAccount.action_at,
      closed_at: updatedAccount.closed_at,
    };

    await client.query(
      `
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details
        )
        VALUES (
          $1::bigint,
          $2,
          'BANK_ACCOUNTS',
          $3::bigint,
          $4::jsonb
        )
      `,
      [
        employeeId,
        auditAction,
        updatedAccount.account_id,
        JSON.stringify(details),
      ],
    );

    await client.query("COMMIT");

    return {
      account_id: updatedAccount.account_id,
      account_number: updatedAccount.account_number,
      customer_id: updatedAccount.customer_id,
      account_type: {
        account_type_id: account.account_type_id,
        name: account.account_type_name,
      },
      balance: updatedAccount.balance,
      status: updatedAccount.status,
      opened_at: updatedAccount.opened_at,
      closed_at: updatedAccount.closed_at,
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original transaction error.
    }
    throw error;
  } finally {
    client.release();
  }
};
