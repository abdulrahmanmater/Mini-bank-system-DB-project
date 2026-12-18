import pool from "../config/database";

export interface Fee {
  fee_id: string;
  transaction_type_id: string;
  transaction_type: string;
  fee_amount: string;
}

export const listFees = async (): Promise<Fee[]> => {
  const result = await pool.query<Fee>(
    `
      SELECT
        f.fee_id::text AS fee_id,
        t.transaction_type_id::text AS transaction_type_id,
        t.name AS transaction_type,
        f.fee_amount::text AS fee_amount
      FROM fees AS f
      JOIN transaction_types AS t ON t.transaction_type_id = f.transaction_type_id
      ORDER BY t.transaction_type_id
    `,
  );

  return result.rows;
};
