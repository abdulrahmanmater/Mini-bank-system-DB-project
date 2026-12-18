import pool from "../config/database";
import { formatMinorToDecimal } from "../utils/money";
import { normalizeIpAddress } from "../utils/request-ip";

type FailedFinancialTransactionType =
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "TRANSFER"
  | "REVERSAL";

export interface FailedLoginAttemptInput {
  userId: string | null;
  failureReason: string;
  ipAddress?: string | null;
}

export interface FailedFinancialAttemptInput {
  userId: string | null;
  transactionTypeName: FailedFinancialTransactionType;
  accountId?: string | null;
  attemptedAmountMinor?: bigint | null;
  failureReason: string;
  ipAddress?: string | null;
}

const normalizeFailureReason = (value: string): string => {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return "Operation failed";
  }

  return trimmed.length > 255 ? trimmed.slice(0, 255) : trimmed;
};

const normalizeAttemptedAmount = (
  amountMinor: bigint | null | undefined,
): string | null => {
  if (amountMinor === null || amountMinor === undefined || amountMinor <= 0n) {
    return null;
  }

  return formatMinorToDecimal(amountMinor);
};

export const recordFailedLoginAttempt = async (
  input: FailedLoginAttemptInput,
): Promise<void> => {
  await pool.query(
    `
      INSERT INTO failed_attempts (
        user_id,
        attempt_type,
        transaction_type_id,
        account_id,
        attempted_amount,
        failure_reason,
        ip_address
      )
      VALUES (
        $1::bigint,
        'LOGIN'::attempt_type,
        NULL,
        NULL,
        NULL,
        $2,
        $3::inet
      )
    `,
    [
      input.userId,
      normalizeFailureReason(input.failureReason),
      normalizeIpAddress(input.ipAddress),
    ],
  );
};

export const recordFailedFinancialAttempt = async (
  input: FailedFinancialAttemptInput,
): Promise<void> => {
  await pool.query(
    `
      INSERT INTO failed_attempts (
        user_id,
        attempt_type,
        transaction_type_id,
        account_id,
        attempted_amount,
        failure_reason,
        ip_address
      )
      SELECT
        $1::bigint,
        'FINANCIAL_TRANSACTION'::attempt_type,
        tt.transaction_type_id,
        ba.account_id,
        $2::numeric(15,2),
        $3,
        $4::inet
      FROM transaction_types AS tt
      LEFT JOIN bank_accounts AS ba ON ba.account_id = $5::bigint
      WHERE tt.name = $6
      LIMIT 1
    `,
    [
      input.userId,
      normalizeAttemptedAmount(input.attemptedAmountMinor),
      normalizeFailureReason(input.failureReason),
      normalizeIpAddress(input.ipAddress),
      input.accountId ?? null,
      input.transactionTypeName,
    ],
  );
};

export interface FailedAttemptItem {
  failed_attempt_id: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  attempt_type: string;
  transaction_type: string | null;
  account_id: string | null;
  attempted_amount: string | null;
  failure_reason: string;
  ip_address: string | null;
  created_at: Date;
}

export interface FailedAttemptCountRow {
  total_items: number;
}

export interface ListFailedAttemptsInput {
  attemptType: string | null;
  userId: string | null;
  transactionType: string | null;
  accountId: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

const FAILED_ATTEMPT_BASE_SELECT = `
  SELECT
    fa.failed_attempt_id::text AS failed_attempt_id,
    fa.user_id::text AS user_id,
    u.full_name AS user_name,
    u.email AS user_email,
    fa.attempt_type,
    tt.name AS transaction_type,
    fa.account_id::text AS account_id,
    fa.attempted_amount::text AS attempted_amount,
    fa.failure_reason,
    fa.ip_address::text AS ip_address,
    fa.created_at
  FROM failed_attempts AS fa
  LEFT JOIN users AS u ON u.user_id = fa.user_id
  LEFT JOIN transaction_types AS tt ON tt.transaction_type_id = fa.transaction_type_id
`;

const FAILED_ATTEMPT_WHERE = `
  WHERE (
    $1::attempt_type IS NULL
    OR fa.attempt_type = $1::attempt_type
  )
  AND (
    $2::bigint IS NULL
    OR fa.user_id = $2::bigint
  )
  AND (
    $3::varchar IS NULL
    OR tt.name = $3::varchar
  )
  AND (
    $4::bigint IS NULL
    OR fa.account_id = $4::bigint
  )
  AND (
    $5::timestamptz IS NULL
    OR fa.created_at >= $5::timestamptz
  )
  AND (
    $6::timestamptz IS NULL
    OR fa.created_at <= $6::timestamptz
  )
`;

export const listFailedAttempts = async (
  input: ListFailedAttemptsInput,
): Promise<{ items: FailedAttemptItem[]; totalItems: number }> => {
  const countResult = await pool.query<FailedAttemptCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      FROM failed_attempts AS fa
      LEFT JOIN users AS u ON u.user_id = fa.user_id
      LEFT JOIN transaction_types AS tt ON tt.transaction_type_id = fa.transaction_type_id
      ${FAILED_ATTEMPT_WHERE}
    `,
    [
      input.attemptType,
      input.userId,
      input.transactionType,
      input.accountId,
      input.from,
      input.to,
    ],
  );

  const itemsResult = await pool.query<FailedAttemptItem>(
    `
      ${FAILED_ATTEMPT_BASE_SELECT}
      ${FAILED_ATTEMPT_WHERE}
      ORDER BY
        CASE WHEN $7 = 'asc' THEN fa.created_at END ASC,
        CASE WHEN $7 = 'asc' THEN fa.failed_attempt_id END ASC,
        CASE WHEN $7 = 'desc' THEN fa.created_at END DESC,
        CASE WHEN $7 = 'desc' THEN fa.failed_attempt_id END DESC
      LIMIT $8 OFFSET $9
    `,
    [
      input.attemptType,
      input.userId,
      input.transactionType,
      input.accountId,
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
