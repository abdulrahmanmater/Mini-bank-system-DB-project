import { DatabaseError, type PoolClient } from "pg";

import pool from "../config/database";
import { UserRole } from "../constants/status";
import { ConflictError } from "../errors/conflict-error";
import { ForbiddenError } from "../errors/forbidden-error";
import type {
  CreateEmployeeBody,
  UpdateEmployeeBody,
} from "../validators/employees.validator";

export type EmployeeUserStatus = "ACTIVE" | "SUSPENDED";
export type EmployeeRole = "EMPLOYEE" | "ADMIN";

export interface EmployeeDetails {
  employee_id: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: EmployeeUserStatus;
  employee_number: string;
  job_title: string;
  hire_date: string;
  created_at: Date;
}

export interface CreateEmployeeInput extends CreateEmployeeBody {
  passwordHash: string;
  actorUserId: string;
}

export interface ListEmployeesInput {
  role: EmployeeRole | null;
  status: EmployeeUserStatus | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

export interface UpdateEmployeeInput {
  employeeId: string;
  actorUserId: string;
  fields: UpdateEmployeeBody;
}

export interface UpdateEmployeeStatusInput {
  employeeId: string;
  actorUserId: string;
  status: EmployeeUserStatus;
}

interface EmployeeCountRow {
  total_items: number;
}

const UNIQUE_CONSTRAINT_MESSAGES: Record<string, string> = {
  users_email_key: "Email already exists",
  users_phone_key: "Phone number already exists",
  employees_employee_number_key: "Employee number already exists",
};

const throwUniqueConflictIfMapped = (error: unknown): void => {
  if (
    error instanceof DatabaseError &&
    error.code === "23505" &&
    error.constraint
  ) {
    const message = UNIQUE_CONSTRAINT_MESSAGES[error.constraint];
    if (message) {
      throw new ConflictError(message);
    }
  }
};

const EMPLOYEE_SELECT = `
  SELECT
    u.user_id::text AS employee_id,
    u.full_name,
    u.email,
    u.phone,
    u.role,
    u.status,
    e.employee_number,
    e.job_title,
    to_char(e.hire_date, 'YYYY-MM-DD') AS hire_date,
    u.created_at
  FROM employees AS e
  INNER JOIN users AS u ON u.user_id = e.user_id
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

export const createEmployee = async (
  input: CreateEmployeeInput,
): Promise<EmployeeDetails> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const actorEmployeeId = await findActorEmployeeId(client, input.actorUserId);

    const userResult = await client.query<{ employee_id: string }>(
      `
        INSERT INTO users (full_name, email, password_hash, phone, role, status)
        VALUES ($1, $2, $3, $4, $5::user_role, 'ACTIVE')
        RETURNING user_id::text AS employee_id
      `,
      [
        input.full_name,
        input.email,
        input.passwordHash,
        input.phone,
        input.role,
      ],
    );

    const employeeId = userResult.rows[0].employee_id;

    await client.query(
      `
        INSERT INTO employees (user_id, employee_number, job_title, hire_date)
        VALUES ($1::bigint, $2, $3, $4::date)
      `,
      [employeeId, input.employee_number, input.job_title, input.hire_date],
    );

    const details = {
      employee_id: employeeId,
      role: input.role,
      status: "ACTIVE",
      employee_number: input.employee_number,
      job_title: input.job_title,
      hire_date: input.hire_date,
      created_by_employee_id: actorEmployeeId,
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
        VALUES ($1::bigint, $2, 'EMPLOYEES', $3::bigint, $4::jsonb)
      `,
      [
        input.actorUserId,
        "EMPLOYEE_CREATED",
        employeeId,
        JSON.stringify(details),
      ],
    );

    const employeeResult = await client.query<EmployeeDetails>(
      `
        ${EMPLOYEE_SELECT}
        WHERE u.user_id = $1::bigint
        LIMIT 1
      `,
      [employeeId],
    );

    await client.query("COMMIT");

    return employeeResult.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original transaction error.
    }
    throwUniqueConflictIfMapped(error);
    throw error;
  } finally {
    client.release();
  }
};

export const listEmployees = async (
  input: ListEmployeesInput,
): Promise<{ items: EmployeeDetails[]; totalItems: number }> => {
  const countResult = await pool.query<EmployeeCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM employees AS e
      INNER JOIN users AS u ON u.user_id = e.user_id
      WHERE (
        $1::user_role IS NULL
        OR u.role = $1::user_role
      )
      AND (
        $2::user_status IS NULL
        OR u.status = $2::user_status
      )
    `,
    [input.role, input.status],
  );

  const itemsResult = await pool.query<EmployeeDetails>(
    `
      ${EMPLOYEE_SELECT}
      WHERE (
        $1::user_role IS NULL
        OR u.role = $1::user_role
      )
      AND (
        $2::user_status IS NULL
        OR u.status = $2::user_status
      )
      ORDER BY
        CASE WHEN $5 = 'asc' THEN u.created_at END ASC,
        CASE WHEN $5 = 'asc' THEN u.user_id END ASC,
        CASE WHEN $5 = 'desc' THEN u.created_at END DESC,
        CASE WHEN $5 = 'desc' THEN u.user_id END DESC
      LIMIT $3 OFFSET $4
    `,
    [input.role, input.status, input.limit, input.offset, input.order],
  );

  return {
    items: itemsResult.rows,
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const findEmployeeById = async (
  employeeId: string,
): Promise<EmployeeDetails | null> => {
  const result = await pool.query<EmployeeDetails>(
    `
      ${EMPLOYEE_SELECT}
      WHERE u.user_id = $1::bigint
      LIMIT 1
    `,
    [employeeId],
  );

  return result.rows[0] ?? null;
};

export const updateEmployee = async (
  input: UpdateEmployeeInput,
): Promise<EmployeeDetails | null> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const actorEmployeeId = await findActorEmployeeId(client, input.actorUserId);

    const targetResult = await client.query<{ employee_id: string }>(
      `
        SELECT u.user_id::text AS employee_id
        FROM users AS u
        INNER JOIN employees AS e ON e.user_id = u.user_id
        WHERE u.user_id = $1::bigint
        FOR UPDATE OF u
        LIMIT 1
      `,
      [input.employeeId],
    );

    if (!targetResult.rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }

    const changedFields: string[] = [];
    const userAssignments: string[] = [];
    const userValues: unknown[] = [];
    const employeeAssignments: string[] = [];
    const employeeValues: unknown[] = [];

    if (input.fields.full_name !== undefined) {
      userValues.push(input.fields.full_name);
      userAssignments.push(`full_name = $${userValues.length}`);
      changedFields.push("full_name");
    }

    if (input.fields.phone !== undefined) {
      userValues.push(input.fields.phone);
      userAssignments.push(`phone = $${userValues.length}`);
      changedFields.push("phone");
    }

    if (input.fields.job_title !== undefined) {
      employeeValues.push(input.fields.job_title);
      employeeAssignments.push(`job_title = $${employeeValues.length}`);
      changedFields.push("job_title");
    }

    if (input.fields.hire_date !== undefined) {
      employeeValues.push(input.fields.hire_date);
      employeeAssignments.push(
        `hire_date = $${employeeValues.length}::date`,
      );
      changedFields.push("hire_date");
    }

    if (userAssignments.length > 0) {
      userValues.push(input.employeeId);
      await client.query(
        `
          UPDATE users
          SET ${userAssignments.join(", ")}, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = $${userValues.length}::bigint
        `,
        userValues,
      );
    }

    if (employeeAssignments.length > 0) {
      employeeValues.push(input.employeeId);
      await client.query(
        `
          UPDATE employees
          SET ${employeeAssignments.join(", ")}
          WHERE user_id = $${employeeValues.length}::bigint
        `,
        employeeValues,
      );
    }

    const details = {
      employee_id: input.employeeId,
      changed_fields: changedFields,
      updated_by_employee_id: actorEmployeeId,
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
        VALUES ($1::bigint, $2, 'EMPLOYEES', $3::bigint, $4::jsonb)
      `,
      [
        input.actorUserId,
        "EMPLOYEE_UPDATED",
        input.employeeId,
        JSON.stringify(details),
      ],
    );

    const employeeResult = await client.query<EmployeeDetails>(
      `
        ${EMPLOYEE_SELECT}
        WHERE u.user_id = $1::bigint
        LIMIT 1
      `,
      [input.employeeId],
    );

    await client.query("COMMIT");

    return employeeResult.rows[0];
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original transaction error.
    }
    throwUniqueConflictIfMapped(error);
    throw error;
  } finally {
    client.release();
  }
};

export const updateEmployeeStatus = async (
  input: UpdateEmployeeStatusInput,
): Promise<EmployeeDetails | null> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const actorEmployeeId = await findActorEmployeeId(client, input.actorUserId);

    let activeAdminCount: number | null = null;

    if (input.status === "SUSPENDED") {
      const activeAdminsResult = await client.query<{ employee_id: string }>(
        `
          SELECT user_id::text AS employee_id
          FROM users
          WHERE role = 'ADMIN' AND status = 'ACTIVE'
          ORDER BY user_id ASC
          FOR UPDATE
        `,
      );

      activeAdminCount = activeAdminsResult.rows.length;
    }

    const targetResult = await client.query<{
      employee_id: string;
      role: UserRole;
      status: EmployeeUserStatus;
    }>(
      `
        SELECT
          u.user_id::text AS employee_id,
          u.role,
          u.status
        FROM users AS u
        INNER JOIN employees AS e ON e.user_id = u.user_id
        WHERE u.user_id = $1::bigint
        FOR UPDATE OF u
        LIMIT 1
      `,
      [input.employeeId],
    );

    const target = targetResult.rows[0];

    if (!target) {
      await client.query("ROLLBACK");
      return null;
    }

    if (input.status === "SUSPENDED" && input.employeeId === input.actorUserId) {
      throw new ConflictError("Cannot suspend your own account");
    }

    if (target.status === input.status) {
      throw new ConflictError(
        `Employee status is already ${input.status}`,
      );
    }

    if (
      input.status === "SUSPENDED" &&
      target.role === UserRole.ADMIN &&
      activeAdminCount !== null &&
      activeAdminCount <= 1
    ) {
      throw new ConflictError(
        "Cannot suspend the last active administrator",
      );
    }

    const previousStatus = target.status;

    const updatedResult = await client.query<{
      status: EmployeeUserStatus;
      updated_at: Date;
    }>(
      `
        UPDATE users
        SET status = $1::user_status, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = $2::bigint
        RETURNING status, updated_at
      `,
      [input.status, input.employeeId],
    );

    if (input.status === "SUSPENDED") {
      await client.query(
        `
          DELETE FROM sessions
          WHERE user_id = $1::bigint
        `,
        [input.employeeId],
      );
    }

    const action =
      input.status === "SUSPENDED"
        ? "EMPLOYEE_SUSPENDED"
        : "EMPLOYEE_REACTIVATED";

    const details = {
      employee_id: input.employeeId,
      previous_status: previousStatus,
      new_status: updatedResult.rows[0].status,
      updated_by_employee_id: actorEmployeeId,
      updated_at: updatedResult.rows[0].updated_at,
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
        VALUES ($1::bigint, $2, 'EMPLOYEES', $3::bigint, $4::jsonb)
      `,
      [input.actorUserId, action, input.employeeId, JSON.stringify(details)],
    );

    const employeeResult = await client.query<EmployeeDetails>(
      `
        ${EMPLOYEE_SELECT}
        WHERE u.user_id = $1::bigint
        LIMIT 1
      `,
      [input.employeeId],
    );

    await client.query("COMMIT");

    return employeeResult.rows[0];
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
