import pool from "../config/database";
import { ConflictError } from "../errors/conflict-error";
import { ForbiddenError } from "../errors/forbidden-error";
import { InternalServerError } from "../errors/internal-server-error";
import { NotFoundError } from "../errors/not-found-error";

export interface BeneficiaryListItem {
  beneficiary_id: string;
  customer_id: string;
  beneficiary_account_id: string;
  beneficiary_account_number: string;
  nickname: string | null;
  created_at: Date;
}

export interface BeneficiaryDetails extends BeneficiaryListItem {
  beneficiary_customer_id: string;
  beneficiary_customer_name: string;
}

export interface CreateBeneficiaryInput {
  customerId: string;
  beneficiaryAccountId: string;
  nickname: string | null;
}

export interface ListBeneficiariesInput {
  customerId: string;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

export interface UpdateBeneficiaryInput {
  beneficiaryId: string;
  customerId: string;
  nickname: string | null;
}

interface BeneficiaryCountRow {
  total_items: number;
}

interface BeneficiaryQueryRow {
  beneficiary_id: string;
  customer_id: string;
  beneficiary_account_id: string;
  beneficiary_account_number: string;
  nickname: string | null;
  created_at: Date;
}

interface BeneficiaryDetailsQueryRow extends BeneficiaryQueryRow {
  beneficiary_customer_id: string;
  beneficiary_customer_name: string;
}

const mapBeneficiaryQueryRow = (row: BeneficiaryQueryRow): BeneficiaryListItem => ({
  beneficiary_id: row.beneficiary_id,
  customer_id: row.customer_id,
  beneficiary_account_id: row.beneficiary_account_id,
  beneficiary_account_number: row.beneficiary_account_number,
  nickname: row.nickname,
  created_at: row.created_at,
});

const mapBeneficiaryDetailsQueryRow = (row: BeneficiaryDetailsQueryRow): BeneficiaryDetails => ({
  beneficiary_id: row.beneficiary_id,
  customer_id: row.customer_id,
  beneficiary_account_id: row.beneficiary_account_id,
  beneficiary_account_number: row.beneficiary_account_number,
  nickname: row.nickname,
  created_at: row.created_at,
  beneficiary_customer_id: row.beneficiary_customer_id,
  beneficiary_customer_name: row.beneficiary_customer_name,
});

export const createBeneficiary = async (
  input: CreateBeneficiaryInput,
): Promise<BeneficiaryDetails> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const customerResult = await client.query<{ user_id: string }>(
      `
        SELECT user_id::text AS user_id
        FROM customers
        WHERE user_id = $1::bigint
        LIMIT 1
      `,
      [input.customerId],
    );

    if (customerResult.rows.length === 0) {
      throw new NotFoundError("Customer not found");
    }

    const accountResult = await client.query<{ account_id: string; account_number: string; customer_id: string; status: string }>(
      `
        SELECT
          account_id::text AS account_id,
          account_number,
          customer_id::text AS customer_id,
          status
        FROM bank_accounts
        WHERE account_id = $1::bigint
        LIMIT 1
      `,
      [input.beneficiaryAccountId],
    );

    const account = accountResult.rows[0];
    if (!account) {
      throw new NotFoundError("Beneficiary account not found");
    }

    if (account.status !== "ACTIVE") {
      throw new ConflictError("Beneficiary account must be active");
    }

    if (account.customer_id === input.customerId) {
      throw new ConflictError("Cannot add your own account as a beneficiary");
    }

    const beneficiaryCustomerResult = await client.query<{ user_id: string; full_name: string }>(
      `
        SELECT u.user_id::text AS user_id, u.full_name
        FROM customers c
        INNER JOIN users u ON u.user_id = c.user_id
        WHERE c.user_id = $1::bigint
        LIMIT 1
      `,
      [account.customer_id],
    );

    const beneficiaryCustomer = beneficiaryCustomerResult.rows[0];
    if (!beneficiaryCustomer) {
      throw new NotFoundError("Beneficiary customer not found");
    }

    let insertedBeneficiary: BeneficiaryDetailsQueryRow | null = null;

    try {
      const insertResult = await client.query<BeneficiaryQueryRow>(
        `
          INSERT INTO beneficiaries (
            customer_id,
            beneficiary_account_id,
            nickname
          )
          VALUES ($1::bigint, $2::bigint, $3)
          RETURNING
            beneficiary_id::text AS beneficiary_id,
            customer_id::text AS customer_id,
            beneficiary_account_id::text AS beneficiary_account_id,
            nickname,
            created_at
        `,
        [input.customerId, input.beneficiaryAccountId, input.nickname],
      );

      const insertedRow = insertResult.rows[0];
      if (!insertedRow) {
        throw new InternalServerError("Failed to create beneficiary");
      }

      // Fetch full details with joins
      const detailsResult = await client.query<BeneficiaryDetailsQueryRow>(
        `
          SELECT
            b.beneficiary_id::text AS beneficiary_id,
            b.customer_id::text AS customer_id,
            b.beneficiary_account_id::text AS beneficiary_account_id,
            ba.account_number AS beneficiary_account_number,
            b.nickname,
            b.created_at,
            bc.user_id::text AS beneficiary_customer_id,
            u.full_name AS beneficiary_customer_name
          FROM beneficiaries b
          INNER JOIN bank_accounts ba ON ba.account_id = b.beneficiary_account_id
          INNER JOIN customers bc ON bc.user_id = ba.customer_id
          INNER JOIN users u ON u.user_id = bc.user_id
          WHERE b.beneficiary_id = $1::bigint
        `,
        [insertedRow.beneficiary_id],
      );

      insertedBeneficiary = detailsResult.rows[0];
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "23505") {
        const pgError = error as { constraint?: string };
        if (pgError.constraint === "beneficiaries_unique_per_customer") {
          throw new ConflictError("This account is already saved as a beneficiary");
        }
      }
      throw error;
    }

    if (!insertedBeneficiary) {
      throw new InternalServerError("Failed to create beneficiary");
    }

    await client.query("COMMIT");

    return mapBeneficiaryDetailsQueryRow(insertedBeneficiary);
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

export const listBeneficiaries = async (
  input: ListBeneficiariesInput,
): Promise<{ items: BeneficiaryListItem[]; totalItems: number }> => {
  const countResult = await pool.query<BeneficiaryCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM beneficiaries
      WHERE customer_id = $1::bigint
    `,
    [input.customerId],
  );

  const itemsResult = await pool.query<BeneficiaryQueryRow>(
    `
      SELECT
        b.beneficiary_id::text AS beneficiary_id,
        b.customer_id::text AS customer_id,
        b.beneficiary_account_id::text AS beneficiary_account_id,
        ba.account_number AS beneficiary_account_number,
        b.nickname,
        b.created_at
      FROM beneficiaries AS b
      INNER JOIN bank_accounts AS ba ON ba.account_id = b.beneficiary_account_id
      WHERE b.customer_id = $1::bigint
      ORDER BY
        CASE WHEN $4 = 'asc' THEN b.created_at END ASC,
        CASE WHEN $4 = 'asc' THEN b.beneficiary_id END ASC,
        CASE WHEN $4 = 'desc' THEN b.created_at END DESC,
        CASE WHEN $4 = 'desc' THEN b.beneficiary_id END DESC
      LIMIT $2 OFFSET $3
    `,
    [input.customerId, input.limit, input.offset, input.order],
  );

  return {
    items: itemsResult.rows.map(mapBeneficiaryQueryRow),
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const findBeneficiaryById = async (
  beneficiaryId: string,
): Promise<BeneficiaryDetails | null> => {
  const result = await pool.query<BeneficiaryDetailsQueryRow>(
    `
      SELECT
        b.beneficiary_id::text AS beneficiary_id,
        b.customer_id::text AS customer_id,
        b.beneficiary_account_id::text AS beneficiary_account_id,
        ba.account_number AS beneficiary_account_number,
        b.nickname,
        b.created_at,
        bc.user_id::text AS beneficiary_customer_id,
        u.full_name AS beneficiary_customer_name
      FROM beneficiaries AS b
      INNER JOIN bank_accounts AS ba ON ba.account_id = b.beneficiary_account_id
      INNER JOIN customers AS bc ON bc.user_id = ba.customer_id
      INNER JOIN users AS u ON u.user_id = bc.user_id
      WHERE b.beneficiary_id = $1::bigint
      LIMIT 1
    `,
    [beneficiaryId],
  );

  const row = result.rows[0];
  return row ? mapBeneficiaryDetailsQueryRow(row) : null;
};

export const updateBeneficiary = async (
  input: UpdateBeneficiaryInput,
): Promise<BeneficiaryDetails> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const updateResult = await client.query<BeneficiaryDetailsQueryRow>(
      `
        UPDATE beneficiaries AS b
        SET nickname = $3
        FROM bank_accounts AS ba
        INNER JOIN customers AS bc ON bc.user_id = ba.customer_id
        INNER JOIN users AS u ON u.user_id = bc.user_id
        WHERE b.beneficiary_id = $1::bigint
          AND b.customer_id = $2::bigint
          AND b.beneficiary_account_id = ba.account_id
        RETURNING
          b.beneficiary_id::text AS beneficiary_id,
          b.customer_id::text AS customer_id,
          b.beneficiary_account_id::text AS beneficiary_account_id,
          ba.account_number AS beneficiary_account_number,
          b.nickname,
          b.created_at,
          bc.user_id::text AS beneficiary_customer_id,
          u.full_name AS beneficiary_customer_name
      `,
      [input.beneficiaryId, input.customerId, input.nickname],
    );

    const updatedBeneficiary = updateResult.rows[0];
    if (!updatedBeneficiary) {
      throw new NotFoundError("Beneficiary not found");
    }

    await client.query("COMMIT");

    return mapBeneficiaryDetailsQueryRow(updatedBeneficiary);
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

export const deleteBeneficiary = async (
  beneficiaryId: string,
  customerId: string,
): Promise<void> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const deleteResult = await client.query(
      `
        DELETE FROM beneficiaries
        WHERE beneficiary_id = $1::bigint
          AND customer_id = $2::bigint
      `,
      [beneficiaryId, customerId],
    );

    if (deleteResult.rowCount === 0) {
      throw new NotFoundError("Beneficiary not found");
    }

    await client.query("COMMIT");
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