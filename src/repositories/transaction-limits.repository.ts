import pool from "../config/database";

export interface TransactionLimit {
  limit_id: string;
  transaction_type_id: string;
  transaction_type: string;
  daily_limit: string;
}

export const listTransactionLimits = async (): Promise<TransactionLimit[]> => {
  const result = await pool.query<TransactionLimit>(
    `
      SELECT
        l.limit_id::text AS limit_id,
        t.transaction_type_id::text AS transaction_type_id,
        t.name AS transaction_type,
        l.daily_limit::text AS daily_limit
      FROM transaction_limits AS l
      JOIN transaction_types AS t ON t.transaction_type_id = l.transaction_type_id
      ORDER BY t.transaction_type_id
    `,
  );

  return result.rows;
};
