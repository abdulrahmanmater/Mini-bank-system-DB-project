import { type PoolClient } from "pg";

import pool from "../config/database";
import { NotFoundError } from "../errors/not-found-error";

interface StatementBalanceRow {
  opening_balance: string;
  closing_balance: string;
}

interface StatementItemRow {
  transaction_id: string;
  transaction_type: string;
  status: string;
  entry_date: Date;
  debit: string;
  credit: string;
  description: string | null;
  initiated_by_user_id: string;
  processed_by_employee_id: string | null;
  running_balance_delta: string;
}

interface StatementCountRow {
  total_items: number;
}

interface StatementSummaryRow {
  transaction_type: string;
  count: number;
  total_debit: string;
  total_credit: string;
}

interface StatementFilters {
  accountId: string;
  from: string | null;
  to: string | null;
  transactionType: string | null;
  status: string | null;
  page: number;
  pageSize: number;
  order: "asc" | "desc";
}

const STATEMENT_BALANCES_SQL = `
  SELECT
    COALESCE(SUM(CASE WHEN $2::timestamptz IS NOT NULL AND je.entry_date < $2::timestamptz THEN jel.credit - jel.debit ELSE 0.00::numeric END), 0.00::numeric)::text AS opening_balance,
    COALESCE(SUM(CASE WHEN $3::timestamptz IS NULL OR je.entry_date <= $3::timestamptz THEN jel.credit - jel.debit ELSE 0.00::numeric END), 0.00::numeric)::text AS closing_balance
  FROM journal_entry_lines AS jel
  INNER JOIN journal_entries AS je ON je.journal_entry_id = jel.journal_entry_id
  WHERE jel.bank_account_id = $1::bigint
`;

const STATEMENT_ITEMS_SQL = `
  WITH windowed_lines AS (
    SELECT
      t.transaction_id::text AS transaction_id,
      tt.name AS transaction_type,
      t.status,
      je.entry_date,
      jel.debit::text AS debit,
      jel.credit::text AS credit,
      je.description,
      t.initiated_by_user_id::text AS initiated_by_user_id,
      t.processed_by_employee_id::text AS processed_by_employee_id,
      SUM(jel.credit - jel.debit) OVER (
        ORDER BY je.entry_date ASC, t.transaction_id ASC
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
      )::text AS running_balance_delta
    FROM journal_entry_lines AS jel
    INNER JOIN journal_entries AS je ON je.journal_entry_id = jel.journal_entry_id
    INNER JOIN transactions AS t ON t.transaction_id = je.transaction_id
    INNER JOIN transaction_types AS tt ON tt.transaction_type_id = t.transaction_type_id
    WHERE jel.bank_account_id = $1::bigint
      AND ($2::timestamptz IS NULL OR je.entry_date >= $2::timestamptz)
      AND ($3::timestamptz IS NULL OR je.entry_date <= $3::timestamptz)
  )
  SELECT
    transaction_id,
    transaction_type,
    status,
    entry_date,
    debit,
    credit,
    description,
    initiated_by_user_id,
    processed_by_employee_id,
    running_balance_delta
  FROM windowed_lines
  WHERE ($4::text IS NULL OR transaction_type = $4)
    AND ($5::transaction_status IS NULL OR status = $5::transaction_status)
  ORDER BY
    CASE WHEN $7 = 'asc' THEN entry_date END ASC,
    CASE WHEN $7 = 'asc' THEN transaction_id END ASC,
    CASE WHEN $7 = 'desc' THEN entry_date END DESC,
    CASE WHEN $7 = 'desc' THEN transaction_id END DESC
  LIMIT $6 OFFSET $8
`;

const STATEMENT_ITEMS_COUNT_SQL = `
  SELECT COUNT(*)::int AS total_items
  FROM journal_entry_lines AS jel
  INNER JOIN journal_entries AS je ON je.journal_entry_id = jel.journal_entry_id
  INNER JOIN transactions AS t ON t.transaction_id = je.transaction_id
  INNER JOIN transaction_types AS tt ON tt.transaction_type_id = t.transaction_type_id
  WHERE jel.bank_account_id = $1::bigint
    AND ($2::timestamptz IS NULL OR je.entry_date >= $2::timestamptz)
    AND ($3::timestamptz IS NULL OR je.entry_date <= $3::timestamptz)
    AND ($4::text IS NULL OR tt.name = $4)
    AND ($5::transaction_status IS NULL OR t.status = $5::transaction_status)
`;

const STATEMENT_SUMMARY_SQL = `
  SELECT
    tt.name AS transaction_type,
    COUNT(*)::int AS count,
    COALESCE(SUM(CASE WHEN jel.debit > 0 THEN jel.debit ELSE 0 END), 0)::text AS total_debit,
    COALESCE(SUM(CASE WHEN jel.credit > 0 THEN jel.credit ELSE 0 END), 0)::text AS total_credit
  FROM journal_entry_lines AS jel
  INNER JOIN journal_entries AS je ON je.journal_entry_id = jel.journal_entry_id
  INNER JOIN transactions AS t ON t.transaction_id = je.transaction_id
  INNER JOIN transaction_types AS tt ON tt.transaction_type_id = t.transaction_type_id
  WHERE jel.bank_account_id = $1::bigint
    AND ($2::timestamptz IS NULL OR je.entry_date >= $2::timestamptz)
    AND ($3::timestamptz IS NULL OR je.entry_date <= $3::timestamptz)
    AND ($4::text IS NULL OR tt.name = $4)
    AND ($5::transaction_status IS NULL OR t.status = $5::transaction_status)
  GROUP BY tt.name
  ORDER BY tt.name
`;

export const getStatementBalances = async (
  client: PoolClient,
  filters: { accountId: string; from: string | null; to: string | null },
): Promise<{ openingBalance: string; closingBalance: string }> => {
  const result = await client.query<StatementBalanceRow>(
    STATEMENT_BALANCES_SQL,
    [filters.accountId, filters.from, filters.to],
  );

  const row = result.rows[0];
  if (!row) {
    throw new NotFoundError("Bank account not found");
  }

  return {
    openingBalance: row.opening_balance,
    closingBalance: row.closing_balance,
  };
};

export const getStatementItems = async (
  client: PoolClient,
  filters: StatementFilters,
): Promise<{ items: StatementItemRow[]; totalItems: number }> => {
  const countResult = await client.query<StatementCountRow>(
    STATEMENT_ITEMS_COUNT_SQL,
    [
      filters.accountId,
      filters.from,
      filters.to,
      filters.transactionType,
      filters.status,
    ],
  );

  const itemsResult = await client.query<StatementItemRow>(
    STATEMENT_ITEMS_SQL,
    [
      filters.accountId,
      filters.from,
      filters.to,
      filters.transactionType,
      filters.status,
      filters.pageSize,
      filters.order,
      (filters.page - 1) * filters.pageSize,
    ],
  );

  return {
    items: itemsResult.rows,
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const getStatementSummary = async (
  client: PoolClient,
  filters: {
    accountId: string;
    from: string | null;
    to: string | null;
    transactionType: string | null;
    status: string | null;
  },
): Promise<StatementSummaryRow[]> => {
  const result = await client.query<StatementSummaryRow>(
    STATEMENT_SUMMARY_SQL,
    [
      filters.accountId,
      filters.from,
      filters.to,
      filters.transactionType,
      filters.status,
    ],
  );

  return result.rows;
};
