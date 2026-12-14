import type { PoolClient } from "pg";

import pool from "../config/database";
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
