import type { PoolClient } from "pg";

import pool from "../config/database";
import { UserRole } from "../constants/status";
import type { RegisterCustomerInput } from "../validators/auth.validator";

export interface CreatedCustomerUser {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: "CUSTOMER";
  status: "ACTIVE";
  customer: {
    national_id: string;
    date_of_birth: string;
    address: string;
    approval_status: "PENDING";
    reviewed_by: string | null;
    reviewed_at: Date | null;
  };
}

interface UserRow {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  role: "CUSTOMER";
  status: "ACTIVE";
}

interface CustomerRow {
  national_id: string;
  date_of_birth: string;
  address: string;
  approval_status: "PENDING";
  reviewed_by: string | null;
  reviewed_at: Date | null;
}

export interface LoginUserRecord {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: "ACTIVE" | "SUSPENDED";
  password_hash: string;
  approval_status: "PENDING" | "APPROVED" | "REJECTED" | null;
}

export interface ReplaceSessionInput {
  sessionId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface DeleteMatchingSessionInput {
  sessionId: string;
  userId: string;
  tokenHash: string;
}

export interface AuthSessionRecord {
  session_id: string;
  user_id: string;
  session_token_hash: string;
  expires_at: Date;
  role: UserRole;
  status: "ACTIVE" | "SUSPENDED";
}

export interface UserProfileRecord {
  user_id: string;
  full_name: string;
  email: string;
  role: UserRole;
  status: "ACTIVE" | "SUSPENDED";
  approval_status: "PENDING" | "APPROVED" | "REJECTED" | null;
}

const createUser = async (
  client: PoolClient,
  input: RegisterCustomerInput,
  passwordHash: string,
): Promise<UserRow> => {
  const result = await client.query<UserRow>(
    `
      INSERT INTO users (full_name, email, password_hash, phone, role, status)
      VALUES ($1, $2, $3, $4, 'CUSTOMER', 'ACTIVE')
      RETURNING
        user_id::text AS id,
        full_name,
        email,
        phone,
        role,
        status
    `,
    [input.full_name, input.email, passwordHash, input.phone],
  );

  return result.rows[0];
};

const createCustomer = async (
  client: PoolClient,
  userId: string,
  input: RegisterCustomerInput,
): Promise<CustomerRow> => {
  const result = await client.query<CustomerRow>(
    `
      INSERT INTO customers (
        user_id,
        national_id,
        date_of_birth,
        address,
        approval_status
      )
      VALUES ($1, $2, $3, $4, 'PENDING')
      RETURNING
        national_id,
        to_char(date_of_birth, 'YYYY-MM-DD') AS date_of_birth,
        address,
        approval_status,
        reviewed_by::text AS reviewed_by,
        reviewed_at
    `,
    [userId, input.national_id, input.date_of_birth, input.address],
  );

  return result.rows[0];
};

export const createCustomerAccount = async (
  input: RegisterCustomerInput,
  passwordHash: string,
): Promise<CreatedCustomerUser> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const user = await createUser(client, input, passwordHash);
    const customer = await createCustomer(client, user.id, input);

    await client.query("COMMIT");

    return {
      ...user,
      customer,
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

export const findUserForLogin = async (
  email: string,
): Promise<LoginUserRecord | null> => {
  const result = await pool.query<LoginUserRecord>(
    `
      SELECT
        u.user_id::text AS id,
        u.full_name,
        u.email,
        u.role,
        u.status,
        u.password_hash,
        c.approval_status
      FROM users AS u
      LEFT JOIN customers AS c ON c.user_id = u.user_id
      WHERE u.email = $1
      LIMIT 1
    `,
    [email],
  );

  return result.rows[0] ?? null;
};

export const findSessionWithUser = async (
  sessionId: string,
): Promise<AuthSessionRecord | null> => {
  const result = await pool.query<AuthSessionRecord>(
    `
      SELECT
        s.session_id::text AS session_id,
        s.user_id::text AS user_id,
        s.session_token_hash,
        s.expires_at,
        u.role,
        u.status
      FROM sessions AS s
      INNER JOIN users AS u ON u.user_id = s.user_id
      WHERE s.session_id = $1
      LIMIT 1
    `,
    [sessionId],
  );

  return result.rows[0] ?? null;
};

export const findUserProfileById = async (
  userId: string,
): Promise<UserProfileRecord | null> => {
  const result = await pool.query<UserProfileRecord>(
    `
      SELECT
        u.user_id::text AS user_id,
        u.full_name,
        u.email,
        u.role,
        u.status,
        c.approval_status
      FROM users AS u
      LEFT JOIN customers AS c ON c.user_id = u.user_id
      WHERE u.user_id = $1::bigint
      LIMIT 1
    `,
    [userId],
  );

  return result.rows[0] ?? null;
};

export const replaceUserSession = async (
  input: ReplaceSessionInput,
): Promise<void> => {
  await pool.query(
    `
      INSERT INTO sessions (
        session_id,
        user_id,
        session_token_hash,
        expires_at
      )
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (user_id) DO UPDATE
      SET
        session_id = EXCLUDED.session_id,
        session_token_hash = EXCLUDED.session_token_hash,
        expires_at = EXCLUDED.expires_at
    `,
    [
      input.sessionId,
      input.userId,
      input.tokenHash,
      input.expiresAt,
    ],
  );
};

export const deleteMatchingSession = async (
  input: DeleteMatchingSessionInput,
): Promise<void> => {
  await pool.query(
    `
      DELETE FROM sessions
      WHERE session_id = $1::uuid
        AND user_id = $2::bigint
        AND session_token_hash = $3
        AND expires_at > CURRENT_TIMESTAMP
    `,
    [input.sessionId, input.userId, input.tokenHash],
  );
};
