import pool from "../config/database";

export interface AccountType {
  account_type_id: string;
  name: string;
  description: string | null;
}

export const listAccountTypes = async (): Promise<AccountType[]> => {
  const result = await pool.query<AccountType>(
    `
      SELECT
        account_type_id::text AS account_type_id,
        name,
        description
      FROM account_types
      ORDER BY account_type_id
    `,
  );

  return result.rows;
};
