import pool from "../config/database";
import type { ListEmployeeActivityQuery } from "../validators/reports.validator";

export interface EmployeeActivityItem {
  employee_id: string;
  employee_number: string;
  employee_name: string;
  employee_role: string;
  employee_status: string;
  total_activity: string;
  customer_approved_count: string;
  customer_rejected_count: string;
  customer_suspended_count: string;
  customer_reactivated_count: string;
  account_opened_count: string;
  account_frozen_count: string;
  account_activated_count: string;
  account_closed_count: string;
  deposit_completed_count: string;
  withdrawal_completed_count: string;
  transaction_reversed_count: string;
  employee_created_count: string;
  employee_updated_count: string;
  employee_suspended_count: string;
  employee_reactivated_count: string;
  first_activity_at: Date | null;
  last_activity_at: Date | null;
}

export interface ListEmployeeActivityInput {
  from: string;
  to: string;
  employeeId: string | null;
  limit: number;
  offset: number;
  sort: string;
  order: "asc" | "desc";
}

interface EmployeeCountRow {
  total_items: number;
}

// The 15 employee-initiated audit actions. TRANSFER_COMPLETED is intentionally
// excluded: it is customer-initiated and its actor is a customer user_id, not
// an employee user_id.
export const EMPLOYEE_AUDIT_ACTIONS = [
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

const ACTION_COUNT_COLUMNS: Record<string, string> = {
  CUSTOMER_APPROVED: "customer_approved_count",
  CUSTOMER_REJECTED: "customer_rejected_count",
  CUSTOMER_SUSPENDED: "customer_suspended_count",
  CUSTOMER_REACTIVATED: "customer_reactivated_count",
  ACCOUNT_OPENED: "account_opened_count",
  ACCOUNT_FROZEN: "account_frozen_count",
  ACCOUNT_ACTIVATED: "account_activated_count",
  ACCOUNT_CLOSED: "account_closed_count",
  DEPOSIT_COMPLETED: "deposit_completed_count",
  WITHDRAWAL_COMPLETED: "withdrawal_completed_count",
  TRANSACTION_REVERSED: "transaction_reversed_count",
  EMPLOYEE_CREATED: "employee_created_count",
  EMPLOYEE_UPDATED: "employee_updated_count",
  EMPLOYEE_SUSPENDED: "employee_suspended_count",
  EMPLOYEE_REACTIVATED: "employee_reactivated_count",
};

const SORT_EXPRESSIONS: Record<string, string> = {
  total_activity: "COUNT(al.audit_log_id)",
  employee_id: "e.user_id::bigint",
  employee_number: "e.employee_number",
  employee_name: "u.full_name",
  employee_role: "u.role",
  employee_status: "u.status",
  first_activity_at: "MIN(al.created_at)",
  last_activity_at: "MAX(al.created_at)",
};

const sortExpression = (sort: string): string => {
  const expression = SORT_EXPRESSIONS[sort];
  if (!expression) {
    throw new Error(`Unsupported report sort field: ${sort}`);
  }
  return expression;
};

const conditionalAggregates = EMPLOYEE_AUDIT_ACTIONS.map(
  (action) =>
    `COUNT(al.audit_log_id) FILTER (WHERE al.action = '${action}')::text AS ${ACTION_COUNT_COLUMNS[action]}`,
).join(",\n    ");

const employeeActionsSqlList = EMPLOYEE_AUDIT_ACTIONS.map(
  (action) => `'${action}'`,
).join(",");

const EMPLOYEE_ACTIVITY_BASE_SELECT = `
  SELECT
    e.user_id::text AS employee_id,
    e.employee_number,
    u.full_name AS employee_name,
    u.role AS employee_role,
    u.status AS employee_status,
    COUNT(al.audit_log_id)::text AS total_activity,
    ${conditionalAggregates},
    MIN(al.created_at) AS first_activity_at,
    MAX(al.created_at) AS last_activity_at
  FROM employees AS e
  INNER JOIN users AS u ON u.user_id = e.user_id
  LEFT JOIN audit_logs AS al
    ON al.user_id = e.user_id
    AND al.created_at >= $1::timestamptz
    AND al.created_at < $2::timestamptz
    AND al.action IN (${employeeActionsSqlList})
`;

const EMPLOYEE_ACTIVITY_WHERE = `
  WHERE ($3::bigint IS NULL OR e.user_id = $3::bigint)
`;

// The count query passes only the optional employee_id as $1, so it needs its
// own WHERE clause (the items query passes five parameters, where employee_id
// is $3). Reusing $3 here with a single bound parameter causes PostgreSQL to
// fail with "could not determine data type of parameter" (42P18).
const EMPLOYEE_ACTIVITY_COUNT_WHERE = `
  WHERE ($1::bigint IS NULL OR e.user_id = $1::bigint)
`;

export const listEmployeeActivity = async (
  input: ListEmployeeActivityInput,
): Promise<{ items: EmployeeActivityItem[]; totalItems: number }> => {
  const countResult = await pool.query<EmployeeCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM employees AS e
      INNER JOIN users AS u ON u.user_id = e.user_id
      ${EMPLOYEE_ACTIVITY_COUNT_WHERE}
    `,
    [input.employeeId],
  );

  const orderDirection = input.order === "asc" ? "ASC" : "DESC";

  const itemsResult = await pool.query<EmployeeActivityItem>(
    `
      ${EMPLOYEE_ACTIVITY_BASE_SELECT}
      ${EMPLOYEE_ACTIVITY_WHERE}
      GROUP BY
        e.user_id,
        e.employee_number,
        u.full_name,
        u.role,
        u.status
      ORDER BY
        ${sortExpression(input.sort)} ${orderDirection},
        e.user_id::bigint ${orderDirection}
      LIMIT $4 OFFSET $5
    `,
    [input.from, input.to, input.employeeId, input.limit, input.offset],
  );

  return {
    items: itemsResult.rows,
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};
