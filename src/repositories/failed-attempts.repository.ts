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
