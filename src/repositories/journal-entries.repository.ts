import pool from "../config/database";

export interface JournalEntryItem {
  journal_entry_id: string;
  transaction_id: string;
  transaction_type: string;
  transaction_status: string;
  transaction_amount: string;
  fee_amount: string;
  description: string | null;
  entry_date: Date;
  total_debit: string;
  total_credit: string;
  line_count: number;
}

export interface JournalEntryLineItem {
  journal_entry_line_id: string;
  ledger_account_id: string;
  account_code: string;
  account_name: string;
  account_category: string;
  bank_account_id: string | null;
  debit: string;
  credit: string;
}

export interface JournalEntryDetail {
  journal_entry_id: string;
  transaction_id: string;
  transaction_type: string;
  transaction_status: string;
  transaction_amount: string;
  fee_amount: string;
  description: string | null;
  entry_date: Date;
  total_debit: string;
  total_credit: string;
  line_count: number;
}

export interface ListJournalEntriesInput {
  transactionId: string | null;
  transactionType: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

interface JournalEntryCountRow {
  total_items: number;
}

const JOURNAL_ENTRY_BASE_SELECT = `
  SELECT
    je.journal_entry_id::text AS journal_entry_id,
    je.transaction_id::text AS transaction_id,
    tt.name AS transaction_type,
    t.status AS transaction_status,
    t.amount::text AS transaction_amount,
    t.fee_amount::text AS fee_amount,
    je.description,
    je.entry_date,
    COALESCE(la.total_debit, '0.00'::text) AS total_debit,
    COALESCE(la.total_credit, '0.00'::text) AS total_credit,
    COALESCE(la.line_count, 0) AS line_count
  FROM journal_entries AS je
  INNER JOIN transactions AS t ON t.transaction_id = je.transaction_id
  INNER JOIN transaction_types AS tt ON tt.transaction_type_id = t.transaction_type_id
  LEFT JOIN (
    SELECT
      journal_entry_id,
      COUNT(*)::int AS line_count,
      COALESCE(SUM(debit), 0)::text AS total_debit,
      COALESCE(SUM(credit), 0)::text AS total_credit
    FROM journal_entry_lines
    GROUP BY journal_entry_id
  ) AS la ON la.journal_entry_id = je.journal_entry_id
`;

const JOURNAL_ENTRY_WHERE = `
  WHERE (
    $1::bigint IS NULL
    OR je.transaction_id = $1::bigint
  )
  AND (
    $2::varchar IS NULL
    OR tt.name = $2::varchar
  )
  AND (
    $3::timestamptz IS NULL
    OR je.entry_date >= $3::timestamptz
  )
  AND (
    $4::timestamptz IS NULL
    OR je.entry_date <= $4::timestamptz
  )
`;

export const listJournalEntries = async (
  input: ListJournalEntriesInput,
): Promise<{ items: JournalEntryItem[]; totalItems: number }> => {
  const countResult = await pool.query<JournalEntryCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM journal_entries AS je
      INNER JOIN transactions AS t ON t.transaction_id = je.transaction_id
      INNER JOIN transaction_types AS tt ON tt.transaction_type_id = t.transaction_type_id
      ${JOURNAL_ENTRY_WHERE}
    `,
    [input.transactionId, input.transactionType, input.from, input.to],
  );

  const itemsResult = await pool.query<JournalEntryItem>(
    `
      ${JOURNAL_ENTRY_BASE_SELECT}
      ${JOURNAL_ENTRY_WHERE}
      ORDER BY
        CASE WHEN $5 = 'asc' THEN je.entry_date END ASC,
        CASE WHEN $5 = 'asc' THEN je.journal_entry_id END ASC,
        CASE WHEN $5 = 'desc' THEN je.entry_date END DESC,
        CASE WHEN $5 = 'desc' THEN je.journal_entry_id END DESC
      LIMIT $6 OFFSET $7
    `,
    [
      input.transactionId,
      input.transactionType,
      input.from,
      input.to,
      input.order,
      input.limit,
      input.offset,
    ],
  );

  return {
    items: itemsResult.rows,
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const getJournalEntry = async (
  journalEntryId: string,
): Promise<{
  journal_entry: JournalEntryDetail | null;
  lines: JournalEntryLineItem[];
}> => {
  const headerResult = await pool.query<JournalEntryDetail>(
    `
      ${JOURNAL_ENTRY_BASE_SELECT}
      WHERE je.journal_entry_id = $1::bigint
    `,
    [journalEntryId],
  );

  const journal_entry = headerResult.rows[0] ?? null;

  const linesResult = await pool.query<JournalEntryLineItem>(
    `
      SELECT
        jel.journal_entry_line_id::text AS journal_entry_line_id,
        jel.ledger_account_id::text AS ledger_account_id,
        la.account_code,
        la.name AS account_name,
        la.account_category,
        jel.bank_account_id::text AS bank_account_id,
        jel.debit::text AS debit,
        jel.credit::text AS credit
      FROM journal_entry_lines AS jel
      INNER JOIN ledger_accounts AS la ON la.ledger_account_id = jel.ledger_account_id
      WHERE jel.journal_entry_id = $1::bigint
      ORDER BY jel.journal_entry_line_id
    `,
    [journalEntryId],
  );

  return {
    journal_entry,
    lines: linesResult.rows,
  };
};
