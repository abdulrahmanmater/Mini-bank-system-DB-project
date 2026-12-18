import type { PoolClient } from "pg";

import pool from "../config/database";
import type { UserRole } from "../constants/status";
import { ConflictError } from "../errors/conflict-error";
import { ForbiddenError } from "../errors/forbidden-error";
import type {
  CustomerApprovalStatus,
  CustomerUserStatus,
} from "../validators/customers.validator";

export interface ListCustomersInput {
  approvalStatus: CustomerApprovalStatus | null;
  status: CustomerUserStatus | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

export interface CustomerListItem {
  customer_id: string;
  full_name: string;
  email: string;
  phone: string;
  status: CustomerUserStatus;
  national_id: string;
  date_of_birth: string;
  address: string;
  approval_status: CustomerApprovalStatus;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
}

export interface CustomerDetails extends CustomerListItem {
  role: UserRole;
}

export interface ReviewCustomerInput {
  customerId: string;
  employeeUserId: string;
  approvalStatus: "APPROVED" | "REJECTED";
}

export interface CustomerReviewRecord {
  customer_id: string;
  approval_status: "APPROVED" | "REJECTED";
  reviewed_by: string;
  reviewed_at: Date;
}

export interface UpdateCustomerStatusInput {
  customerId: string;
  actorUserId: string;
  status: CustomerUserStatus;
  reason?: string;
}

interface CustomerCountRow {
  total_items: number;
}

const CUSTOMER_DETAILS_SELECT = `
  SELECT
    c.user_id::text AS customer_id,
    u.full_name,
    u.email,
    u.phone,
    u.role,
    u.status,
    c.national_id,
    to_char(c.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
    c.address,
    c.approval_status,
    c.reviewed_by::text AS reviewed_by,
    c.reviewed_at,
    u.created_at
  FROM customers AS c
  INNER JOIN users AS u ON u.user_id = c.user_id
`;

const findActorEmployeeId = async (
  client: PoolClient,
  actorUserId: string,
): Promise<string> => {
  const result = await client.query<{ employee_id: string }>(
    `
      SELECT user_id::text AS employee_id
      FROM employees
      WHERE user_id = $1::bigint
      LIMIT 1
    `,
    [actorUserId],
  );

  const actor = result.rows[0];

  if (!actor) {
    throw new ForbiddenError("Employee profile not found");
  }

  return actor.employee_id;
};

export const listCustomers = async (
  input: ListCustomersInput,
): Promise<{ items: CustomerListItem[]; totalItems: number }> => {
  const countResult = await pool.query<CustomerCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM customers AS c
      INNER JOIN users AS u ON u.user_id = c.user_id
      WHERE (
        $1::customer_approval_status IS NULL
        OR c.approval_status = $1::customer_approval_status
      )
      AND (
        $2::user_status IS NULL
        OR u.status = $2::user_status
      )
    `,
    [input.approvalStatus, input.status],
  );

  const itemsResult = await pool.query<CustomerListItem>(
    `
      SELECT
        c.user_id::text AS customer_id,
        u.full_name,
        u.email,
        u.phone,
        u.status,
        c.national_id,
        to_char(c.date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
        c.address,
        c.approval_status,
        c.reviewed_by::text AS reviewed_by,
        c.reviewed_at,
        u.created_at
      FROM customers AS c
      INNER JOIN users AS u ON u.user_id = c.user_id
      WHERE (
        $1::customer_approval_status IS NULL
        OR c.approval_status = $1::customer_approval_status
      )
      AND (
        $2::user_status IS NULL
        OR u.status = $2::user_status
      )
      ORDER BY
        CASE WHEN $5 = 'asc' THEN u.created_at END ASC,
        CASE WHEN $5 = 'asc' THEN c.user_id END ASC,
        CASE WHEN $5 = 'desc' THEN u.created_at END DESC,
        CASE WHEN $5 = 'desc' THEN c.user_id END DESC
      LIMIT $3 OFFSET $4
    `,
    [
      input.approvalStatus,
      input.status,
      input.limit,
      input.offset,
      input.order,
    ],
  );

  return {
    items: itemsResult.rows,
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const findCustomerById = async (
  customerId: string,
): Promise<CustomerDetails | null> => {
  const result = await pool.query<CustomerDetails>(
    `
      ${CUSTOMER_DETAILS_SELECT}
      WHERE c.user_id = $1::bigint
      LIMIT 1
    `,
    [customerId],
  );

  return result.rows[0] ?? null;
};

export const reviewCustomer = async (
  input: ReviewCustomerInput,
): Promise<CustomerReviewRecord | null> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const updateResult = await client.query<CustomerReviewRecord>(
      `
        UPDATE customers AS c
        SET
          approval_status = $1::customer_approval_status,
          reviewed_by = e.user_id,
          reviewed_at = CURRENT_TIMESTAMP
        FROM employees AS e
        WHERE c.user_id = $2::bigint
          AND c.approval_status = 'PENDING'
          AND e.user_id = $3::bigint
        RETURNING
          c.user_id::text AS customer_id,
          c.approval_status,
          c.reviewed_by::text AS reviewed_by,
          c.reviewed_at
      `,
      [input.approvalStatus, input.customerId, input.employeeUserId],
    );

    const reviewedCustomer = updateResult.rows[0];

    if (!reviewedCustomer) {
      await client.query("ROLLBACK");
      return null;
    }

    const action =
      input.approvalStatus === "APPROVED"
        ? "CUSTOMER_APPROVED"
        : "CUSTOMER_REJECTED";

    const details = {
      customer_id: reviewedCustomer.customer_id,
      previous_approval_status: "PENDING",
      new_approval_status: reviewedCustomer.approval_status,
      reviewed_by: reviewedCustomer.reviewed_by,
      reviewed_at: reviewedCustomer.reviewed_at,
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
        VALUES ($1::bigint, $2, 'CUSTOMERS', $3::bigint, $4::jsonb)
      `,
      [
        input.employeeUserId,
        action,
        reviewedCustomer.customer_id,
        JSON.stringify(details),
      ],
    );

    await client.query("COMMIT");

    return reviewedCustomer;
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

export const updateCustomerStatus = async (
  input: UpdateCustomerStatusInput,
): Promise<CustomerDetails | null> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const actorEmployeeId = await findActorEmployeeId(client, input.actorUserId);

    const userLockResult = await client.query<{
      user_id: string;
      status: CustomerUserStatus;
    }>(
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
      await client.query("ROLLBACK");
      return null;
    }

    const customerLockResult = await client.query<{
      customer_id: string;
      approval_status: "PENDING" | "APPROVED" | "REJECTED";
    }>(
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
      await client.query("ROLLBACK");
      return null;
    }

    if (userLock.status === input.status) {
      throw new ConflictError(
        `Customer status is already ${input.status}`,
      );
    }

    const previousStatus = userLock.status;

    const updatedResult = await client.query<{
      status: CustomerUserStatus;
      updated_at: Date;
    }>(
      `
        UPDATE users
        SET status = $1::user_status, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $2::bigint
        RETURNING status, updated_at
      `,
      [input.status, input.customerId],
    );

    if (input.status === "SUSPENDED") {
      await client.query(
        `
          DELETE FROM sessions
          WHERE user_id = $1::bigint
        `,
        [input.customerId],
      );
    }

    const updatedRow = updatedResult.rows[0];
    const action =
      input.status === "SUSPENDED"
        ? "CUSTOMER_SUSPENDED"
        : "CUSTOMER_REACTIVATED";

    const details: Record<string, unknown> = {
      customer_id: customerLock.customer_id,
      previous_status: previousStatus,
      new_status: updatedRow.status,
      updated_by_employee_id: actorEmployeeId,
      updated_at: updatedRow.updated_at,
    };

    if (input.reason !== undefined) {
      details.reason = input.reason;
    }

    await client.query(
      `
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details
        )
        VALUES ($1::bigint, $2, 'CUSTOMERS', $3::bigint, $4::jsonb)
      `,
      [
        input.actorUserId,
        action,
        input.customerId,
        JSON.stringify(details),
      ],
    );

    const customerResult = await client.query<CustomerDetails>(
      `
        ${CUSTOMER_DETAILS_SELECT}
        WHERE c.user_id = $1::bigint
        LIMIT 1
      `,
      [input.customerId],
    );

    await client.query("COMMIT");

    return customerResult.rows[0] ?? null;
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
