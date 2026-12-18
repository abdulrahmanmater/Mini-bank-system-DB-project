import { DatabaseError, type PoolClient } from "pg";

import pool from "../config/database";
import { AppError } from "../errors/app-error";
import { BadRequestError } from "../errors/bad-request-error";
import { ConflictError } from "../errors/conflict-error";
import { ForbiddenError } from "../errors/forbidden-error";
import { InternalServerError } from "../errors/internal-server-error";
import { NotFoundError } from "../errors/not-found-error";
import { recordFailedFinancialAttempt } from "./failed-attempts.repository";
import {
  MAX_MINOR_UNITS,
  formatMinorToDecimal,
  parseDecimalToMinor,
} from "../utils/money";
import type { TransferAmountMode } from "../validators/transactions.validator";

type CashTransactionKind = "DEPOSIT" | "WITHDRAWAL";
type TransactionKind = CashTransactionKind | "TRANSFER" | "REVERSAL";

const BANK_CASH_LEDGER_CODE = "1000";
const CUSTOMER_DEPOSITS_LEDGER_CODE = "2000";
const WITHDRAWAL_FEE_REVENUE_LEDGER_CODE = "4100";
const TRANSFER_FEE_REVENUE_LEDGER_CODE = "4000";
const IDEMPOTENCY_CONFLICT_MESSAGE =
  "Idempotency key already used with a different request";
const NON_BUSINESS_FAILURE_MESSAGES = new Set([
  "Deposit fee must be zero",
  "Reversal fee must be zero",
]);

export interface TransactionRecord {
  transaction_id: string;
  transaction_type: TransactionKind;
  status: string;
  source_account_id: string | null;
  destination_account_id: string | null;
  initiated_by_user_id: string;
  processed_by_employee_id: string | null;
  amount: string;
  fee_amount: string;
  total_amount: string;
  reference_transaction_id: string | null;
  idempotency_key: string;
  description: string | null;
  created_at: Date;
  completed_at: Date | null;
}

export interface CashTransactionRepositoryInput {
  accountId: string;
  amountMinor: bigint;
  description: string | null;
  idempotencyKey: string;
  employeeUserId: string;
  ipAddress?: string | null;
}

export interface CashTransactionResult {
  transaction: TransactionRecord;
  replayed: boolean;
}

export interface TransferTransactionRecord extends TransactionRecord {
  amount_mode: TransferAmountMode;
  requested_amount: string;
}

export interface TransferTransactionRepositoryInput {
  sourceAccountId: string;
  destinationAccountId: string;
  requestedMinor: bigint;
  amountMode: TransferAmountMode;
  description: string | null;
  idempotencyKey: string;
  customerUserId: string;
  ipAddress?: string | null;
}

export interface TransferTransactionResult {
  transaction: TransferTransactionRecord;
  replayed: boolean;
}

export interface ReversalTransactionRepositoryInput {
  originalTransactionId: string;
  reason: string;
  idempotencyKey: string;
  employeeUserId: string;
  ipAddress?: string | null;
}

export interface ReversalTransactionResult {
  transaction: TransactionRecord;
  replayed: boolean;
}

interface TransferFingerprint {
  amount_mode: TransferAmountMode;
  requested_amount: string;
  source_account_id: string;
  destination_account_id: string;
  description: string | null;
}

interface AuditDetailsRow {
  details: Record<string, unknown> | null;
}

interface DailyLimitRow {
  daily_limit: string;
}

interface DailyTotalRow {
  total: string;
}

interface TransactionTypeRow {
  transaction_type_id: string;
  name: string;
}

interface FeeRow {
  fee_amount: string;
}

interface LedgerAccountRow {
  ledger_account_id: string;
  account_code: string;
  is_active: boolean;
}

interface TransactionRow {
  transaction_id: string;
  transaction_type_id: string;
  source_account_id: string | null;
  destination_account_id: string | null;
  initiated_by_user_id: string;
  processed_by_employee_id: string | null;
  amount: string;
  fee_amount: string;
  status: string;
  reference_transaction_id: string | null;
  idempotency_key: string | null;
  description: string | null;
  created_at: Date;
  completed_at: Date | null;
}

interface OriginalTransactionRow extends TransactionRow {
  transaction_type_name: string;
}

interface LockedBankAccountRow {
  account_id: string;
  customer_id: string;
  balance: string;
  status: "ACTIVE" | "FROZEN" | "CLOSED";
}

interface AccountOwnerRow {
  customer_id: string;
}

interface LockedUserRow {
  user_id: string;
  status: "ACTIVE" | "SUSPENDED";
}

interface CustomerApprovalRow {
  approval_status: "PENDING" | "APPROVED" | "REJECTED";
}

interface FailedFinancialAttemptContext {
  accountId: string | null;
  attemptedAmountMinor: bigint | null;
}

interface JournalLineInput {
  ledgerAccountId: string;
  bankAccountId: string | null;
  debitMinor: bigint;
  creditMinor: bigint;
}

const EXISTING_TRANSACTION_SQL = `
  SELECT
    transaction_id::text AS transaction_id,
    transaction_type_id::text AS transaction_type_id,
    source_account_id::text AS source_account_id,
    destination_account_id::text AS destination_account_id,
    initiated_by_user_id::text AS initiated_by_user_id,
    processed_by_employee_id::text AS processed_by_employee_id,
    amount::text AS amount,
    fee_amount::text AS fee_amount,
    status,
    reference_transaction_id::text AS reference_transaction_id,
    idempotency_key::text AS idempotency_key,
    description,
    created_at,
    completed_at
  FROM transactions
  WHERE initiated_by_user_id = $1::bigint
    AND idempotency_key = $2::uuid
  LIMIT 1
`;

const parseDbMoneyToMinor = (value: string): bigint => {
  const minor = parseDecimalToMinor(value);

  if (minor === null) {
    throw new InternalServerError("Invalid monetary value stored in database");
  }

  return minor;
};

const logFailedFinancialAttemptSafely = async (
  transactionTypeName: TransactionKind,
  actorUserId: string,
  context: FailedFinancialAttemptContext,
  ipAddress: string | null | undefined,
  error: unknown,
): Promise<void> => {
  if (!(error instanceof AppError) || error.statusCode >= 500) {
    return;
  }

  if (NON_BUSINESS_FAILURE_MESSAGES.has(error.message)) {
    return;
  }

  try {
    await recordFailedFinancialAttempt({
      userId: actorUserId,
      transactionTypeName,
      accountId: context.accountId,
      attemptedAmountMinor: context.attemptedAmountMinor,
      failureReason: error.message || "Financial transaction failed",
      ipAddress: ipAddress ?? null,
    });
  } catch {
    // Never mask the original financial error if failure logging fails.
  }
};

const findEmployeeIdOrThrow = async (
  client: PoolClient,
  employeeUserId: string,
): Promise<string> => {
  const employeeResult = await client.query<{ employee_id: string }>(
    `
      SELECT user_id::text AS employee_id
      FROM employees
      WHERE user_id = $1::bigint
      LIMIT 1
    `,
    [employeeUserId],
  );

  const employee = employeeResult.rows[0];
  if (!employee) {
    throw new ForbiddenError("Employee profile not found");
  }

  return employee.employee_id;
};

const resolveTransactionType = async (
  client: PoolClient,
  kind: TransactionKind,
): Promise<TransactionTypeRow> => {
  const result = await client.query<TransactionTypeRow>(
    `
      SELECT
        transaction_type_id::text AS transaction_type_id,
        name
      FROM transaction_types
      WHERE name = $1
      LIMIT 1
    `,
    [kind],
  );

  const transactionType = result.rows[0];
  if (!transactionType) {
    throw new InternalServerError(`Transaction type ${kind} is not configured`);
  }

  return transactionType;
};

const resolveFeeMinor = async (
  client: PoolClient,
  transactionTypeId: string,
  kind: TransactionKind,
): Promise<bigint> => {
  const result = await client.query<FeeRow>(
    `
      SELECT fee_amount::text AS fee_amount
      FROM fees
      WHERE transaction_type_id = $1::bigint
      LIMIT 1
    `,
    [transactionTypeId],
  );

  const fee = result.rows[0];
  if (!fee) {
    throw new InternalServerError(
      `Fee configuration is missing for transaction type ${kind}`,
    );
  }

  const feeMinor = parseDbMoneyToMinor(fee.fee_amount);

  if (feeMinor < 0n) {
    throw new InternalServerError("Configured fee amount is invalid");
  }

  return feeMinor;
};

const resolveDailyLimitMinor = async (
  client: PoolClient,
  transactionTypeId: string,
): Promise<bigint> => {
  const result = await client.query<DailyLimitRow>(
    `
      SELECT daily_limit::text AS daily_limit
      FROM transaction_limits
      WHERE transaction_type_id = $1::bigint
      LIMIT 1
    `,
    [transactionTypeId],
  );

  const limit = result.rows[0];
  if (!limit) {
    throw new InternalServerError(
      "Daily transfer limit configuration is missing",
    );
  }

  const limitMinor = parseDbMoneyToMinor(limit.daily_limit);

  if (limitMinor <= 0n) {
    throw new InternalServerError(
      "Daily transfer limit configuration is invalid",
    );
  }

  return limitMinor;
};

const TRANSFER_AUDIT_SQL = `
  SELECT details
  FROM audit_logs
  WHERE entity_type = 'TRANSACTIONS'
    AND entity_id = $1::bigint
    AND action = 'TRANSFER_COMPLETED'
  LIMIT 1
`;

const CANONICAL_DECIMAL_STRING_REGEX = /^(0|[1-9]\d*)\.\d{2}$/;
const POSITIVE_BIGINT_STRING_REGEX = /^[1-9]\d*$/;
const MAX_POSTGRES_BIGINT = 9223372036854775807n;

const isValidPositiveBigIntString = (value: string): boolean => {
  return (
    POSITIVE_BIGINT_STRING_REGEX.test(value) &&
    BigInt(value) <= MAX_POSTGRES_BIGINT
  );
};

const parseTransferFingerprint = (
  details: unknown,
): TransferFingerprint | null => {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return null;
  }

  const record = details as Record<string, unknown>;

  const amountMode = record.amount_mode;
  if (amountMode !== "RECIPIENT_AMOUNT" && amountMode !== "TOTAL_DEBIT") {
    return null;
  }

  const requestedAmount = record.requested_amount;
  if (
    typeof requestedAmount !== "string" ||
    !CANONICAL_DECIMAL_STRING_REGEX.test(requestedAmount)
  ) {
    return null;
  }

  const requestedMinor = parseDecimalToMinor(requestedAmount);
  if (
    requestedMinor === null ||
    requestedMinor <= 0n ||
    requestedMinor > MAX_MINOR_UNITS
  ) {
    return null;
  }

  const sourceAccountId = record.source_account_id;
  const destinationAccountId = record.destination_account_id;
  if (
    typeof sourceAccountId !== "string" ||
    !isValidPositiveBigIntString(sourceAccountId) ||
    typeof destinationAccountId !== "string" ||
    !isValidPositiveBigIntString(destinationAccountId) ||
    sourceAccountId === destinationAccountId
  ) {
    return null;
  }

  const description = record.description;
  if (description !== null) {
    if (
      typeof description !== "string" ||
      description.length === 0 ||
      description.length > 255 ||
      description.trim() !== description
    ) {
      return null;
    }
  }

  return {
    amount_mode: amountMode,
    requested_amount: requestedAmount,
    source_account_id: sourceAccountId,
    destination_account_id: destinationAccountId,
    description: description as string | null,
  };
};

const isSameTransferFingerprint = (
  stored: TransferFingerprint,
  expected: TransferFingerprint,
): boolean => {
  return (
    stored.amount_mode === expected.amount_mode &&
    stored.requested_amount === expected.requested_amount &&
    stored.source_account_id === expected.source_account_id &&
    stored.destination_account_id === expected.destination_account_id &&
    stored.description === expected.description
  );
};

const mapTransferTransactionRow = (
  row: TransactionRow,
  fingerprint: TransferFingerprint,
): TransferTransactionRecord => {
  return {
    ...mapTransactionRow(row, "TRANSFER"),
    amount_mode: fingerprint.amount_mode,
    requested_amount: fingerprint.requested_amount,
  };
};

const findTransferFingerprint = async (
  client: PoolClient,
  transactionId: string,
): Promise<TransferFingerprint | null> => {
  const result = await client.query<AuditDetailsRow>(TRANSFER_AUDIT_SQL, [
    transactionId,
  ]);

  const auditRow = result.rows[0];
  if (!auditRow) {
    return null;
  }

  return parseTransferFingerprint(auditRow.details);
};

const resolveLedgerAccountIds = async (
  client: PoolClient,
  requiredCodes: string[],
): Promise<Map<string, string>> => {
  const result = await client.query<LedgerAccountRow>(
    `
      SELECT
        ledger_account_id::text AS ledger_account_id,
        account_code,
        is_active
      FROM ledger_accounts
      WHERE account_code = ANY($1::text[])
    `,
    [requiredCodes],
  );

  const ledgerAccounts = new Map<string, string>();

  for (const code of requiredCodes) {
    const ledgerAccount = result.rows.find((row) => row.account_code === code);

    if (!ledgerAccount || !ledgerAccount.is_active) {
      throw new InternalServerError(
        `Ledger account ${code} is not configured or is inactive`,
      );
    }

    ledgerAccounts.set(code, ledgerAccount.ledger_account_id);
  }

  return ledgerAccounts;
};

const isSameNormalizedRequest = (
  existing: TransactionRow,
  expected: {
    transactionTypeId: string;
    kind: CashTransactionKind;
    accountId: string;
    amountMinor: bigint;
    description: string | null;
  },
): boolean => {
  if (existing.transaction_type_id !== expected.transactionTypeId) {
    return false;
  }

  const existingAmountMinor = parseDecimalToMinor(existing.amount);
  if (
    existingAmountMinor === null ||
    existingAmountMinor !== expected.amountMinor
  ) {
    return false;
  }

  if (expected.kind === "DEPOSIT") {
    if (
      existing.destination_account_id !== expected.accountId ||
      existing.source_account_id !== null
    ) {
      return false;
    }
  } else if (
    existing.source_account_id !== expected.accountId ||
    existing.destination_account_id !== null
  ) {
    return false;
  }

  return (existing.description ?? null) === expected.description;
};

const mapTransactionRow = (
  row: TransactionRow,
  transactionType: TransactionKind,
): TransactionRecord => {
  const amountMinor = parseDbMoneyToMinor(row.amount);
  const feeMinor = parseDbMoneyToMinor(row.fee_amount);

  return {
    transaction_id: row.transaction_id,
    transaction_type: transactionType,
    status: row.status,
    source_account_id: row.source_account_id,
    destination_account_id: row.destination_account_id,
    initiated_by_user_id: row.initiated_by_user_id,
    processed_by_employee_id: row.processed_by_employee_id,
    amount: formatMinorToDecimal(amountMinor),
    fee_amount: formatMinorToDecimal(feeMinor),
    total_amount: formatMinorToDecimal(amountMinor + feeMinor),
    reference_transaction_id: row.reference_transaction_id,
    idempotency_key: row.idempotency_key ?? "",
    description: row.description,
    created_at: row.created_at,
    completed_at: row.completed_at,
  };
};

const assertBalancedJournalLines = (lines: JournalLineInput[]): void => {
  let totalDebit = 0n;
  let totalCredit = 0n;

  for (const line of lines) {
    const hasDebitOnly = line.debitMinor > 0n && line.creditMinor === 0n;
    const hasCreditOnly = line.creditMinor > 0n && line.debitMinor === 0n;

    if (!hasDebitOnly && !hasCreditOnly) {
      throw new InternalServerError("Unbalanced journal entry");
    }

    totalDebit += line.debitMinor;
    totalCredit += line.creditMinor;
  }

  if (lines.length === 0 || totalDebit !== totalCredit || totalDebit <= 0n) {
    throw new InternalServerError("Unbalanced journal entry");
  }
};

const executeCashTransaction = async (
  kind: CashTransactionKind,
  input: CashTransactionRepositoryInput,
): Promise<CashTransactionResult> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const employeeId = await findEmployeeIdOrThrow(
      client,
      input.employeeUserId,
    );

    const transactionType = await resolveTransactionType(client, kind);

    const existingResult = await client.query<TransactionRow>(
      EXISTING_TRANSACTION_SQL,
      [input.employeeUserId, input.idempotencyKey],
    );

    const existingTransaction = existingResult.rows[0];
    if (existingTransaction) {
      const isSameRequest = isSameNormalizedRequest(existingTransaction, {
        transactionTypeId: transactionType.transaction_type_id,
        kind,
        accountId: input.accountId,
        amountMinor: input.amountMinor,
        description: input.description,
      });

      if (!isSameRequest) {
        throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
      }

      await client.query("COMMIT");

      return {
        transaction: mapTransactionRow(existingTransaction, kind),
        replayed: true,
      };
    }

    const feeMinor = await resolveFeeMinor(
      client,
      transactionType.transaction_type_id,
      kind,
    );

    if (kind === "DEPOSIT" && feeMinor !== 0n) {
      throw new ConflictError("Deposit fee must be zero");
    }

    if (
      kind === "WITHDRAWAL" &&
      input.amountMinor + feeMinor > MAX_MINOR_UNITS
    ) {
      throw new BadRequestError(
        "Withdrawal amount plus fee exceeds the maximum allowed amount",
        [
          {
            field: "body.amount",
            message:
              "Withdrawal amount plus fee exceeds the maximum allowed amount",
          },
        ],
      );
    }

    const requiredLedgerCodes =
      kind === "WITHDRAWAL" && feeMinor > 0n
        ? [
            BANK_CASH_LEDGER_CODE,
            CUSTOMER_DEPOSITS_LEDGER_CODE,
            WITHDRAWAL_FEE_REVENUE_LEDGER_CODE,
          ]
        : [BANK_CASH_LEDGER_CODE, CUSTOMER_DEPOSITS_LEDGER_CODE];

    const ledgerAccountIds = await resolveLedgerAccountIds(
      client,
      requiredLedgerCodes,
    );

    const bankCashLedgerAccountId = ledgerAccountIds.get(
      BANK_CASH_LEDGER_CODE,
    )!;
    const customerDepositsLedgerAccountId = ledgerAccountIds.get(
      CUSTOMER_DEPOSITS_LEDGER_CODE,
    )!;

    let resultingBalanceMinor: bigint;
    let journalLines: JournalLineInput[];

    if (kind === "DEPOSIT") {
      const accountResult = await client.query<LockedBankAccountRow>(
        `
          SELECT
            account_id::text AS account_id,
            customer_id::text AS customer_id,
            balance::text AS balance,
            status
          FROM bank_accounts
          WHERE account_id = $1::bigint
          FOR UPDATE
        `,
        [input.accountId],
      );

      const bankAccount = accountResult.rows[0];
      if (!bankAccount) {
        throw new NotFoundError("Bank account not found");
      }

      if (bankAccount.status !== "ACTIVE") {
        throw new ConflictError("Bank account is not active");
      }

      const customerResult = await client.query<CustomerApprovalRow>(
        `
          SELECT approval_status
          FROM customers
          WHERE user_id = $1::bigint
          LIMIT 1
        `,
        [bankAccount.customer_id],
      );

      const customer = customerResult.rows[0];
      if (!customer) {
        throw new NotFoundError("Customer not found");
      }

      if (customer.approval_status !== "APPROVED") {
        throw new ConflictError("Customer is not approved");
      }

      // Approved deposit rule: the account owner may be ACTIVE or SUSPENDED.
      // users.status is a DB enum with only those two values, so no extra check is needed.

      const balanceMinor = parseDbMoneyToMinor(bankAccount.balance);
      resultingBalanceMinor = balanceMinor + input.amountMinor + feeMinor;

      if (resultingBalanceMinor > MAX_MINOR_UNITS) {
        throw new ConflictError(
          "Resulting balance exceeds the maximum allowed amount",
        );
      }

      journalLines = [
        {
          ledgerAccountId: bankCashLedgerAccountId,
          bankAccountId: null,
          debitMinor: input.amountMinor,
          creditMinor: 0n,
        },
        {
          ledgerAccountId: customerDepositsLedgerAccountId,
          bankAccountId: bankAccount.account_id,
          debitMinor: 0n,
          creditMinor: input.amountMinor,
        },
      ];
    } else {
      const ownerResult = await client.query<AccountOwnerRow>(
        `
          SELECT customer_id::text AS customer_id
          FROM bank_accounts
          WHERE account_id = $1::bigint
          LIMIT 1
        `,
        [input.accountId],
      );

      const accountOwner = ownerResult.rows[0];
      if (!accountOwner) {
        throw new NotFoundError("Bank account not found");
      }

      const userResult = await client.query<LockedUserRow>(
        `
          SELECT
            user_id::text AS user_id,
            status
          FROM users
          WHERE user_id = $1::bigint
          FOR SHARE
        `,
        [accountOwner.customer_id],
      );

      const accountOwnerUser = userResult.rows[0];
      if (!accountOwnerUser) {
        throw new InternalServerError("Account owner not found");
      }

      const accountResult = await client.query<LockedBankAccountRow>(
        `
          SELECT
            account_id::text AS account_id,
            customer_id::text AS customer_id,
            balance::text AS balance,
            status
          FROM bank_accounts
          WHERE account_id = $1::bigint
          FOR UPDATE
        `,
        [input.accountId],
      );

      const bankAccount = accountResult.rows[0];
      if (!bankAccount) {
        throw new NotFoundError("Bank account not found");
      }

      const customerResult = await client.query<{
        approval_status: "PENDING" | "APPROVED" | "REJECTED";
      }>(
        `
          SELECT approval_status
          FROM customers
          WHERE user_id = $1::bigint
          LIMIT 1
        `,
        [bankAccount.customer_id],
      );

      const customer = customerResult.rows[0];
      if (!customer) {
        throw new InternalServerError("Customer not found for bank account");
      }

      if (accountOwnerUser.status !== "ACTIVE") {
        throw new ConflictError("Account owner is not active");
      }

      if (customer.approval_status !== "APPROVED") {
        throw new ConflictError("Customer is not approved");
      }

      if (bankAccount.status !== "ACTIVE") {
        throw new ConflictError("Bank account is not active");
      }

      const totalMinor = input.amountMinor + feeMinor;
      const balanceMinor = parseDbMoneyToMinor(bankAccount.balance);

      if (balanceMinor < totalMinor) {
        throw new ConflictError("Insufficient balance");
      }

      resultingBalanceMinor = balanceMinor - totalMinor;

      journalLines = [
        {
          ledgerAccountId: customerDepositsLedgerAccountId,
          bankAccountId: bankAccount.account_id,
          debitMinor: totalMinor,
          creditMinor: 0n,
        },
        {
          ledgerAccountId: bankCashLedgerAccountId,
          bankAccountId: null,
          debitMinor: 0n,
          creditMinor: input.amountMinor,
        },
      ];

      if (feeMinor > 0n) {
        journalLines.push({
          ledgerAccountId: ledgerAccountIds.get(
            WITHDRAWAL_FEE_REVENUE_LEDGER_CODE,
          )!,
          bankAccountId: null,
          debitMinor: 0n,
          creditMinor: feeMinor,
        });
      }
    }

    assertBalancedJournalLines(journalLines);

    await client.query(
      `
        UPDATE bank_accounts
        SET balance = $1::numeric(15,2)
        WHERE account_id = $2::bigint
      `,
      [formatMinorToDecimal(resultingBalanceMinor), input.accountId],
    );

    const isDeposit = kind === "DEPOSIT";

    const transactionResult = await client.query<TransactionRow>(
      `
        INSERT INTO transactions (
          transaction_type_id,
          source_account_id,
          destination_account_id,
          initiated_by_user_id,
          processed_by_employee_id,
          amount,
          fee_amount,
          status,
          idempotency_key,
          description,
          completed_at
        )
        VALUES (
          $1::bigint,
          $2::bigint,
          $3::bigint,
          $4::bigint,
          $5::bigint,
          $6::numeric(15,2),
          $7::numeric(15,2),
          'COMPLETED',
          $8::uuid,
          $9,
          CURRENT_TIMESTAMP
        )
        RETURNING
          transaction_id::text AS transaction_id,
          transaction_type_id::text AS transaction_type_id,
          source_account_id::text AS source_account_id,
          destination_account_id::text AS destination_account_id,
          initiated_by_user_id::text AS initiated_by_user_id,
          processed_by_employee_id::text AS processed_by_employee_id,
          amount::text AS amount,
          fee_amount::text AS fee_amount,
          status,
          reference_transaction_id::text AS reference_transaction_id,
          idempotency_key::text AS idempotency_key,
          description,
          created_at,
          completed_at
      `,
      [
        transactionType.transaction_type_id,
        isDeposit ? null : input.accountId,
        isDeposit ? input.accountId : null,
        input.employeeUserId,
        employeeId,
        formatMinorToDecimal(input.amountMinor),
        formatMinorToDecimal(feeMinor),
        input.idempotencyKey,
        input.description,
      ],
    );

    const insertedTransaction = transactionResult.rows[0];
    if (!insertedTransaction) {
      throw new InternalServerError("Failed to create transaction");
    }

    const journalEntryResult = await client.query<{
      journal_entry_id: string;
    }>(
      `
        INSERT INTO journal_entries (
          transaction_id,
          description
        )
        VALUES ($1::bigint, $2)
        RETURNING journal_entry_id::text AS journal_entry_id
      `,
      [insertedTransaction.transaction_id, input.description],
    );

    const journalEntry = journalEntryResult.rows[0];
    if (!journalEntry) {
      throw new InternalServerError("Failed to create journal entry");
    }

    for (const line of journalLines) {
      await client.query(
        `
          INSERT INTO journal_entry_lines (
            journal_entry_id,
            ledger_account_id,
            bank_account_id,
            debit,
            credit
          )
          VALUES (
            $1::bigint,
            $2::bigint,
            $3::bigint,
            $4::numeric(15,2),
            $5::numeric(15,2)
          )
        `,
        [
          journalEntry.journal_entry_id,
          line.ledgerAccountId,
          line.bankAccountId,
          formatMinorToDecimal(line.debitMinor),
          formatMinorToDecimal(line.creditMinor),
        ],
      );
    }

    const details = {
      transaction_id: insertedTransaction.transaction_id,
      transaction_type: kind,
      source_account_id: insertedTransaction.source_account_id,
      destination_account_id: insertedTransaction.destination_account_id,
      initiated_by_user_id: input.employeeUserId,
      processed_by_employee_id: employeeId,
      amount: formatMinorToDecimal(input.amountMinor),
      fee_amount: formatMinorToDecimal(feeMinor),
      total_amount: formatMinorToDecimal(input.amountMinor + feeMinor),
      resulting_balance: formatMinorToDecimal(resultingBalanceMinor),
      description: input.description,
      idempotency_key: input.idempotencyKey,
    };

    await client.query(
      `
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details
        )
        VALUES (
          $1::bigint,
          $2,
          'TRANSACTIONS',
          $3::bigint,
          $4::jsonb
        )
      `,
      [
        input.employeeUserId,
        isDeposit ? "DEPOSIT_COMPLETED" : "WITHDRAWAL_COMPLETED",
        insertedTransaction.transaction_id,
        JSON.stringify(details),
      ],
    );

    await client.query("COMMIT");

    return {
      transaction: mapTransactionRow(insertedTransaction, kind),
      replayed: false,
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

const executeCashTransactionWithRecovery = async (
  kind: CashTransactionKind,
  input: CashTransactionRepositoryInput,
): Promise<CashTransactionResult> => {
  const failureContext: FailedFinancialAttemptContext = {
    accountId: input.accountId,
    attemptedAmountMinor: input.amountMinor,
  };

  try {
    return await executeCashTransaction(kind, input);
  } catch (error) {
    if (
      error instanceof DatabaseError &&
      error.code === "23505" &&
      error.constraint === "uq_transactions_idempotency"
    ) {
      try {
        const transactionTypeResult = await pool.query<TransactionTypeRow>(
          `
            SELECT
              transaction_type_id::text AS transaction_type_id,
              name
            FROM transaction_types
            WHERE name = $1
            LIMIT 1
          `,
          [kind],
        );

        const transactionType = transactionTypeResult.rows[0];
        if (!transactionType) {
          throw error;
        }

        const existingResult = await pool.query<TransactionRow>(
          EXISTING_TRANSACTION_SQL,
          [input.employeeUserId, input.idempotencyKey],
        );

        const existingTransaction = existingResult.rows[0];
        if (!existingTransaction) {
          throw error;
        }

        const isSameRequest = isSameNormalizedRequest(existingTransaction, {
          transactionTypeId: transactionType.transaction_type_id,
          kind,
          accountId: input.accountId,
          amountMinor: input.amountMinor,
          description: input.description,
        });

        if (!isSameRequest) {
          throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
        }

        return {
          transaction: mapTransactionRow(existingTransaction, kind),
          replayed: true,
        };
      } catch (recoveryError) {
        await logFailedFinancialAttemptSafely(
          kind,
          input.employeeUserId,
          failureContext,
          input.ipAddress,
          recoveryError,
        );
        throw recoveryError;
      }
    }

    await logFailedFinancialAttemptSafely(
      kind,
      input.employeeUserId,
      failureContext,
      input.ipAddress,
      error,
    );
    throw error;
  }
};

export const createDepositTransaction = async (
  input: CashTransactionRepositoryInput,
): Promise<CashTransactionResult> => {
  return executeCashTransactionWithRecovery("DEPOSIT", input);
};

export const createWithdrawalTransaction = async (
  input: CashTransactionRepositoryInput,
): Promise<CashTransactionResult> => {
  return executeCashTransactionWithRecovery("WITHDRAWAL", input);
};

const executeTransferTransaction = async (
  input: TransferTransactionRepositoryInput,
): Promise<TransferTransactionResult> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    if (input.sourceAccountId === input.destinationAccountId) {
      throw new BadRequestError("Source and destination accounts must differ", [
        {
          field: "body.destination_account_id",
          message: "Source and destination accounts must differ",
        },
      ]);
    }

    const userResult = await client.query<LockedUserRow>(
      `
        SELECT
          user_id::text AS user_id,
          status
        FROM users
        WHERE user_id = $1::bigint
        FOR SHARE
      `,
      [input.customerUserId],
    );

    const initiatingUser = userResult.rows[0];
    if (!initiatingUser) {
      throw new InternalServerError("Initiating user not found");
    }

    if (initiatingUser.status !== "ACTIVE") {
      throw new ForbiddenError("Account is suspended");
    }

    const transactionType = await resolveTransactionType(client, "TRANSFER");

    const expectedFingerprint: TransferFingerprint = {
      amount_mode: input.amountMode,
      requested_amount: formatMinorToDecimal(input.requestedMinor),
      source_account_id: input.sourceAccountId,
      destination_account_id: input.destinationAccountId,
      description: input.description,
    };

    const existingResult = await client.query<TransactionRow>(
      EXISTING_TRANSACTION_SQL,
      [input.customerUserId, input.idempotencyKey],
    );

    const existingTransaction = existingResult.rows[0];
    if (existingTransaction) {
      if (
        existingTransaction.transaction_type_id !==
        transactionType.transaction_type_id
      ) {
        throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
      }

      const storedFingerprint = await findTransferFingerprint(
        client,
        existingTransaction.transaction_id,
      );

      if (!storedFingerprint) {
        throw new InternalServerError(
          "Transfer idempotency fingerprint is missing or malformed",
        );
      }

      if (!isSameTransferFingerprint(storedFingerprint, expectedFingerprint)) {
        throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
      }

      await client.query("COMMIT");

      return {
        transaction: mapTransferTransactionRow(
          existingTransaction,
          storedFingerprint,
        ),
        replayed: true,
      };
    }

    const feeMinor = await resolveFeeMinor(
      client,
      transactionType.transaction_type_id,
      "TRANSFER",
    );

    const dailyLimitMinor = await resolveDailyLimitMinor(
      client,
      transactionType.transaction_type_id,
    );

    const recipientMinor =
      input.amountMode === "RECIPIENT_AMOUNT"
        ? input.requestedMinor
        : input.requestedMinor - feeMinor;
    const totalDebitMinor =
      input.amountMode === "RECIPIENT_AMOUNT"
        ? input.requestedMinor + feeMinor
        : input.requestedMinor;

    if (recipientMinor <= 0n) {
      throw new BadRequestError("Recipient amount must be greater than zero", [
        {
          field: "body.amount",
          message: "Recipient amount must be greater than zero",
        },
      ]);
    }

    if (totalDebitMinor > MAX_MINOR_UNITS) {
      throw new BadRequestError(
        "Total debit exceeds the maximum allowed amount",
        [
          {
            field: "body.amount",
            message: "Total debit exceeds the maximum allowed amount",
          },
        ],
      );
    }

    const requiredLedgerCodes =
      feeMinor > 0n
        ? [CUSTOMER_DEPOSITS_LEDGER_CODE, TRANSFER_FEE_REVENUE_LEDGER_CODE]
        : [CUSTOMER_DEPOSITS_LEDGER_CODE];

    const ledgerAccountIds = await resolveLedgerAccountIds(
      client,
      requiredLedgerCodes,
    );

    const customerDepositsLedgerAccountId = ledgerAccountIds.get(
      CUSTOMER_DEPOSITS_LEDGER_CODE,
    )!;

    const [firstAccountId, secondAccountId] =
      BigInt(input.sourceAccountId) < BigInt(input.destinationAccountId)
        ? [input.sourceAccountId, input.destinationAccountId]
        : [input.destinationAccountId, input.sourceAccountId];

    const lockedAccounts = new Map<string, LockedBankAccountRow>();

    for (const accountId of [firstAccountId, secondAccountId]) {
      const accountResult = await client.query<LockedBankAccountRow>(
        `
          SELECT
            account_id::text AS account_id,
            customer_id::text AS customer_id,
            balance::text AS balance,
            status
          FROM bank_accounts
          WHERE account_id = $1::bigint
          FOR UPDATE
        `,
        [accountId],
      );

      const bankAccount = accountResult.rows[0];
      if (!bankAccount) {
        throw new NotFoundError("Bank account not found");
      }

      lockedAccounts.set(accountId, bankAccount);
    }

    const sourceAccount = lockedAccounts.get(input.sourceAccountId)!;
    const destinationAccount = lockedAccounts.get(input.destinationAccountId)!;

    if (sourceAccount.customer_id !== input.customerUserId) {
      throw new ForbiddenError(
        "Source account does not belong to the authenticated customer",
      );
    }

    const customerResult = await client.query<{
      approval_status: "PENDING" | "APPROVED" | "REJECTED";
    }>(
      `
        SELECT approval_status
        FROM customers
        WHERE user_id = $1::bigint
        LIMIT 1
      `,
      [input.customerUserId],
    );

    const customer = customerResult.rows[0];
    if (!customer) {
      throw new InternalServerError("Customer profile not found");
    }

    if (customer.approval_status !== "APPROVED") {
      throw new ConflictError("Customer is not approved");
    }

    if (sourceAccount.status !== "ACTIVE") {
      throw new ConflictError("Source bank account is not active");
    }

    if (destinationAccount.status !== "ACTIVE") {
      throw new ConflictError("Destination bank account is not active");
    }

    const dailyTotalResult = await client.query<DailyTotalRow>(
      `
        SELECT COALESCE(SUM(amount + fee_amount), 0)::text AS total
        FROM transactions
        WHERE initiated_by_user_id = $1::bigint
          AND transaction_type_id = $2::bigint
          AND status = 'COMPLETED'
          AND created_at >= (
            date_trunc(
              'day',
              statement_timestamp() AT TIME ZONE 'Africa/Cairo'
            )
            AT TIME ZONE 'Africa/Cairo'
          )
          AND created_at < (
            (
              date_trunc(
                'day',
                statement_timestamp() AT TIME ZONE 'Africa/Cairo'
              )
              + INTERVAL '1 day'
            )
            AT TIME ZONE 'Africa/Cairo'
          )
      `,
      [input.customerUserId, transactionType.transaction_type_id],
    );

    const dailyTotalRow = dailyTotalResult.rows[0];
    if (!dailyTotalRow) {
      throw new InternalServerError("Failed to calculate daily transfer total");
    }

    const existingDailyTotalMinor = parseDbMoneyToMinor(dailyTotalRow.total);

    if (existingDailyTotalMinor + totalDebitMinor > dailyLimitMinor) {
      throw new ConflictError("Daily transfer limit exceeded");
    }

    const sourceBalanceMinor = parseDbMoneyToMinor(sourceAccount.balance);

    if (sourceBalanceMinor < totalDebitMinor) {
      throw new ConflictError("Insufficient balance");
    }

    const destinationBalanceMinor = parseDbMoneyToMinor(
      destinationAccount.balance,
    );
    const destinationResultingBalanceMinor =
      destinationBalanceMinor + recipientMinor;

    if (destinationResultingBalanceMinor > MAX_MINOR_UNITS) {
      throw new BadRequestError(
        "Destination resulting balance exceeds the maximum allowed amount",
        [
          {
            field: "body.amount",
            message:
              "Destination resulting balance exceeds the maximum allowed amount",
          },
        ],
      );
    }

    const sourceResultingBalanceMinor = sourceBalanceMinor - totalDebitMinor;

    const journalLines: JournalLineInput[] = [
      {
        ledgerAccountId: customerDepositsLedgerAccountId,
        bankAccountId: sourceAccount.account_id,
        debitMinor: totalDebitMinor,
        creditMinor: 0n,
      },
      {
        ledgerAccountId: customerDepositsLedgerAccountId,
        bankAccountId: destinationAccount.account_id,
        debitMinor: 0n,
        creditMinor: recipientMinor,
      },
    ];

    if (feeMinor > 0n) {
      journalLines.push({
        ledgerAccountId: ledgerAccountIds.get(
          TRANSFER_FEE_REVENUE_LEDGER_CODE,
        )!,
        bankAccountId: null,
        debitMinor: 0n,
        creditMinor: feeMinor,
      });
    }

    assertBalancedJournalLines(journalLines);

    await client.query(
      `
        UPDATE bank_accounts
        SET balance = $1::numeric(15,2)
        WHERE account_id = $2::bigint
      `,
      [
        formatMinorToDecimal(sourceResultingBalanceMinor),
        sourceAccount.account_id,
      ],
    );

    await client.query(
      `
        UPDATE bank_accounts
        SET balance = $1::numeric(15,2)
        WHERE account_id = $2::bigint
      `,
      [
        formatMinorToDecimal(destinationResultingBalanceMinor),
        destinationAccount.account_id,
      ],
    );

    const transactionResult = await client.query<TransactionRow>(
      `
        INSERT INTO transactions (
          transaction_type_id,
          source_account_id,
          destination_account_id,
          initiated_by_user_id,
          processed_by_employee_id,
          amount,
          fee_amount,
          status,
          idempotency_key,
          description,
          completed_at
        )
        VALUES (
          $1::bigint,
          $2::bigint,
          $3::bigint,
          $4::bigint,
          NULL,
          $5::numeric(15,2),
          $6::numeric(15,2),
          'COMPLETED',
          $7::uuid,
          $8,
          CURRENT_TIMESTAMP
        )
        RETURNING
          transaction_id::text AS transaction_id,
          transaction_type_id::text AS transaction_type_id,
          source_account_id::text AS source_account_id,
          destination_account_id::text AS destination_account_id,
          initiated_by_user_id::text AS initiated_by_user_id,
          processed_by_employee_id::text AS processed_by_employee_id,
          amount::text AS amount,
          fee_amount::text AS fee_amount,
          status,
          reference_transaction_id::text AS reference_transaction_id,
          idempotency_key::text AS idempotency_key,
          description,
          created_at,
          completed_at
      `,
      [
        transactionType.transaction_type_id,
        sourceAccount.account_id,
        destinationAccount.account_id,
        input.customerUserId,
        formatMinorToDecimal(recipientMinor),
        formatMinorToDecimal(feeMinor),
        input.idempotencyKey,
        input.description,
      ],
    );

    const insertedTransaction = transactionResult.rows[0];
    if (!insertedTransaction) {
      throw new InternalServerError("Failed to create transaction");
    }

    const journalEntryResult = await client.query<{
      journal_entry_id: string;
    }>(
      `
        INSERT INTO journal_entries (
          transaction_id,
          description
        )
        VALUES ($1::bigint, $2)
        RETURNING journal_entry_id::text AS journal_entry_id
      `,
      [insertedTransaction.transaction_id, input.description],
    );

    const journalEntry = journalEntryResult.rows[0];
    if (!journalEntry) {
      throw new InternalServerError("Failed to create journal entry");
    }

    for (const line of journalLines) {
      await client.query(
        `
          INSERT INTO journal_entry_lines (
            journal_entry_id,
            ledger_account_id,
            bank_account_id,
            debit,
            credit
          )
          VALUES (
            $1::bigint,
            $2::bigint,
            $3::bigint,
            $4::numeric(15,2),
            $5::numeric(15,2)
          )
        `,
        [
          journalEntry.journal_entry_id,
          line.ledgerAccountId,
          line.bankAccountId,
          formatMinorToDecimal(line.debitMinor),
          formatMinorToDecimal(line.creditMinor),
        ],
      );
    }

    const details = {
      transaction_id: insertedTransaction.transaction_id,
      transaction_type: "TRANSFER",
      amount_mode: expectedFingerprint.amount_mode,
      requested_amount: expectedFingerprint.requested_amount,
      source_account_id: expectedFingerprint.source_account_id,
      destination_account_id: expectedFingerprint.destination_account_id,
      initiated_by_user_id: input.customerUserId,
      processed_by_employee_id: null,
      amount: formatMinorToDecimal(recipientMinor),
      fee_amount: formatMinorToDecimal(feeMinor),
      total_amount: formatMinorToDecimal(totalDebitMinor),
      resulting_source_balance: formatMinorToDecimal(
        sourceResultingBalanceMinor,
      ),
      resulting_destination_balance: formatMinorToDecimal(
        destinationResultingBalanceMinor,
      ),
      description: input.description,
      idempotency_key: input.idempotencyKey,
    };

    await client.query(
      `
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details
        )
        VALUES (
          $1::bigint,
          'TRANSFER_COMPLETED',
          'TRANSACTIONS',
          $2::bigint,
          $3::jsonb
        )
      `,
      [
        input.customerUserId,
        insertedTransaction.transaction_id,
        JSON.stringify(details),
      ],
    );

    await client.query("COMMIT");

    return {
      transaction: mapTransferTransactionRow(
        insertedTransaction,
        expectedFingerprint,
      ),
      replayed: false,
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

const executeTransferTransactionWithRecovery = async (
  input: TransferTransactionRepositoryInput,
): Promise<TransferTransactionResult> => {
  const failureContext: FailedFinancialAttemptContext = {
    accountId: input.sourceAccountId,
    attemptedAmountMinor: input.requestedMinor,
  };

  try {
    return await executeTransferTransaction(input);
  } catch (error) {
    if (
      error instanceof DatabaseError &&
      error.code === "23505" &&
      error.constraint === "uq_transactions_idempotency"
    ) {
      try {
        const transactionTypeResult = await pool.query<TransactionTypeRow>(
          `
            SELECT
              transaction_type_id::text AS transaction_type_id,
              name
            FROM transaction_types
            WHERE name = $1
            LIMIT 1
          `,
          ["TRANSFER"],
        );

        const transactionType = transactionTypeResult.rows[0];
        if (!transactionType) {
          throw error;
        }

        const existingResult = await pool.query<TransactionRow>(
          EXISTING_TRANSACTION_SQL,
          [input.customerUserId, input.idempotencyKey],
        );

        const existingTransaction = existingResult.rows[0];
        if (!existingTransaction) {
          throw error;
        }

        if (
          existingTransaction.transaction_type_id !==
          transactionType.transaction_type_id
        ) {
          throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
        }

        const auditResult = await pool.query<AuditDetailsRow>(
          TRANSFER_AUDIT_SQL,
          [existingTransaction.transaction_id],
        );

        const auditRow = auditResult.rows[0];
        const storedFingerprint = auditRow
          ? parseTransferFingerprint(auditRow.details)
          : null;

        if (!storedFingerprint) {
          throw new InternalServerError(
            "Transfer idempotency fingerprint is missing or malformed",
          );
        }

        const expectedFingerprint: TransferFingerprint = {
          amount_mode: input.amountMode,
          requested_amount: formatMinorToDecimal(input.requestedMinor),
          source_account_id: input.sourceAccountId,
          destination_account_id: input.destinationAccountId,
          description: input.description,
        };

        if (
          !isSameTransferFingerprint(storedFingerprint, expectedFingerprint)
        ) {
          throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
        }

        return {
          transaction: mapTransferTransactionRow(
            existingTransaction,
            storedFingerprint,
          ),
          replayed: true,
        };
      } catch (recoveryError) {
        await logFailedFinancialAttemptSafely(
          "TRANSFER",
          input.customerUserId,
          failureContext,
          input.ipAddress,
          recoveryError,
        );
        throw recoveryError;
      }
    }

    await logFailedFinancialAttemptSafely(
      "TRANSFER",
      input.customerUserId,
      failureContext,
      input.ipAddress,
      error,
    );
    throw error;
  }
};

export const createTransferTransaction = async (
  input: TransferTransactionRepositoryInput,
): Promise<TransferTransactionResult> => {
  return executeTransferTransactionWithRecovery(input);
};

type OriginalTransactionKind = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER";

const isSameReversalRequest = (
  existing: TransactionRow,
  reversalTransactionTypeId: string,
  input: ReversalTransactionRepositoryInput,
): boolean => {
  return (
    existing.transaction_type_id === reversalTransactionTypeId &&
    existing.reference_transaction_id === input.originalTransactionId &&
    (existing.description ?? null) === input.reason
  );
};

const executeReversalTransaction = async (
  input: ReversalTransactionRepositoryInput,
  failureContext: FailedFinancialAttemptContext,
): Promise<ReversalTransactionResult> => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const employeeId = await findEmployeeIdOrThrow(
      client,
      input.employeeUserId,
    );

    const reversalTransactionType = await resolveTransactionType(
      client,
      "REVERSAL",
    );

    const existingResult = await client.query<TransactionRow>(
      EXISTING_TRANSACTION_SQL,
      [input.employeeUserId, input.idempotencyKey],
    );

    const existingTransaction = existingResult.rows[0];
    if (existingTransaction) {
      if (
        !isSameReversalRequest(
          existingTransaction,
          reversalTransactionType.transaction_type_id,
          input,
        )
      ) {
        throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
      }

      await client.query("COMMIT");

      return {
        transaction: mapTransactionRow(existingTransaction, "REVERSAL"),
        replayed: true,
      };
    }

    const originalResult = await client.query<OriginalTransactionRow>(
      `
        SELECT
          t.transaction_id::text AS transaction_id,
          t.transaction_type_id::text AS transaction_type_id,
          t.source_account_id::text AS source_account_id,
          t.destination_account_id::text AS destination_account_id,
          t.initiated_by_user_id::text AS initiated_by_user_id,
          t.processed_by_employee_id::text AS processed_by_employee_id,
          t.amount::text AS amount,
          t.fee_amount::text AS fee_amount,
          t.status,
          t.reference_transaction_id::text AS reference_transaction_id,
          t.idempotency_key::text AS idempotency_key,
          t.description,
          t.created_at,
          t.completed_at,
          tt.name AS transaction_type_name
        FROM transactions AS t
        INNER JOIN transaction_types AS tt
          ON tt.transaction_type_id = t.transaction_type_id
        WHERE t.transaction_id = $1::bigint
        FOR UPDATE OF t
        LIMIT 1
      `,
      [input.originalTransactionId],
    );

    const originalTransaction = originalResult.rows[0];
    if (!originalTransaction) {
      throw new NotFoundError("Transaction not found");
    }

    failureContext.accountId =
      originalTransaction.destination_account_id ??
      originalTransaction.source_account_id;
    const trackedOriginalAmountMinor = parseDecimalToMinor(
      originalTransaction.amount,
    );
    if (
      trackedOriginalAmountMinor !== null &&
      trackedOriginalAmountMinor > 0n
    ) {
      failureContext.attemptedAmountMinor = trackedOriginalAmountMinor;
    }

    const existingAfterLockResult = await client.query<TransactionRow>(
      EXISTING_TRANSACTION_SQL,
      [input.employeeUserId, input.idempotencyKey],
    );

    const existingAfterLock = existingAfterLockResult.rows[0];
    if (existingAfterLock) {
      if (
        !isSameReversalRequest(
          existingAfterLock,
          reversalTransactionType.transaction_type_id,
          input,
        )
      ) {
        throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
      }

      await client.query("COMMIT");

      return {
        transaction: mapTransactionRow(existingAfterLock, "REVERSAL"),
        replayed: true,
      };
    }

    if (originalTransaction.transaction_type_name === "REVERSAL") {
      throw new ConflictError("A reversal transaction cannot be reversed");
    }

    if (
      originalTransaction.transaction_type_name !== "DEPOSIT" &&
      originalTransaction.transaction_type_name !== "WITHDRAWAL" &&
      originalTransaction.transaction_type_name !== "TRANSFER"
    ) {
      throw new InternalServerError(
        "Original transaction type is not supported",
      );
    }

    if (originalTransaction.status !== "COMPLETED") {
      if (originalTransaction.status === "REVERSED") {
        throw new ConflictError("Transaction has already been reversed");
      }

      throw new ConflictError("Only completed transactions can be reversed");
    }

    const originalKind =
      originalTransaction.transaction_type_name as OriginalTransactionKind;
    const amountMinor = parseDbMoneyToMinor(originalTransaction.amount);
    const feeMinor = parseDbMoneyToMinor(originalTransaction.fee_amount);

    if (amountMinor <= 0n || feeMinor < 0n) {
      throw new InternalServerError(
        "Invalid monetary value stored in database",
      );
    }

    const reversalFeeMinor = await resolveFeeMinor(
      client,
      reversalTransactionType.transaction_type_id,
      "REVERSAL",
    );

    if (reversalFeeMinor !== 0n) {
      throw new ConflictError("Reversal fee must be zero");
    }

    let debitAccountId: string | null;
    let creditAccountId: string | null;

    if (originalKind === "DEPOSIT") {
      if (!originalTransaction.destination_account_id) {
        throw new InternalServerError(
          "Original transaction accounts are inconsistent",
        );
      }

      debitAccountId = originalTransaction.destination_account_id;
      creditAccountId = null;
    } else if (originalKind === "WITHDRAWAL") {
      if (!originalTransaction.source_account_id) {
        throw new InternalServerError(
          "Original transaction accounts are inconsistent",
        );
      }

      debitAccountId = null;
      creditAccountId = originalTransaction.source_account_id;
    } else {
      if (
        !originalTransaction.source_account_id ||
        !originalTransaction.destination_account_id
      ) {
        throw new InternalServerError(
          "Original transaction accounts are inconsistent",
        );
      }

      debitAccountId = originalTransaction.destination_account_id;
      creditAccountId = originalTransaction.source_account_id;
    }

    const affectedAccountIds = [
      ...new Set(
        [debitAccountId, creditAccountId].filter(
          (accountId): accountId is string => accountId !== null,
        ),
      ),
    ];

    const requiredLedgerCodes =
      originalKind === "DEPOSIT"
        ? [BANK_CASH_LEDGER_CODE, CUSTOMER_DEPOSITS_LEDGER_CODE]
        : originalKind === "WITHDRAWAL"
          ? feeMinor > 0n
            ? [
                BANK_CASH_LEDGER_CODE,
                CUSTOMER_DEPOSITS_LEDGER_CODE,
                WITHDRAWAL_FEE_REVENUE_LEDGER_CODE,
              ]
            : [BANK_CASH_LEDGER_CODE, CUSTOMER_DEPOSITS_LEDGER_CODE]
          : feeMinor > 0n
            ? [CUSTOMER_DEPOSITS_LEDGER_CODE, TRANSFER_FEE_REVENUE_LEDGER_CODE]
            : [CUSTOMER_DEPOSITS_LEDGER_CODE];

    const ledgerAccountIds = await resolveLedgerAccountIds(
      client,
      requiredLedgerCodes,
    );

    const bankCashLedgerAccountId = ledgerAccountIds.get(BANK_CASH_LEDGER_CODE);
    const customerDepositsLedgerAccountId = ledgerAccountIds.get(
      CUSTOMER_DEPOSITS_LEDGER_CODE,
    )!;

    const ownerIds = new Set<string>();

    for (const accountId of affectedAccountIds) {
      const ownerResult = await client.query<AccountOwnerRow>(
        `
          SELECT customer_id::text AS customer_id
          FROM bank_accounts
          WHERE account_id = $1::bigint
          LIMIT 1
        `,
        [accountId],
      );

      const accountOwner = ownerResult.rows[0];
      if (!accountOwner) {
        throw new NotFoundError("Bank account not found");
      }

      ownerIds.add(accountOwner.customer_id);
    }

    const sortedOwnerIds = [...ownerIds].sort((left, right) =>
      BigInt(left) < BigInt(right) ? -1 : BigInt(left) > BigInt(right) ? 1 : 0,
    );

    const lockedUsers = new Map<string, LockedUserRow>();

    for (const ownerId of sortedOwnerIds) {
      const userResult = await client.query<LockedUserRow>(
        `
          SELECT
            user_id::text AS user_id,
            status
          FROM users
          WHERE user_id = $1::bigint
          FOR SHARE
        `,
        [ownerId],
      );

      const lockedUser = userResult.rows[0];
      if (!lockedUser) {
        throw new InternalServerError("Account owner not found");
      }

      lockedUsers.set(ownerId, lockedUser);
    }

    const sortedAccountIds = [...affectedAccountIds].sort((left, right) =>
      BigInt(left) < BigInt(right) ? -1 : BigInt(left) > BigInt(right) ? 1 : 0,
    );

    const lockedAccounts = new Map<string, LockedBankAccountRow>();

    for (const accountId of sortedAccountIds) {
      const accountResult = await client.query<LockedBankAccountRow>(
        `
          SELECT
            account_id::text AS account_id,
            customer_id::text AS customer_id,
            balance::text AS balance,
            status
          FROM bank_accounts
          WHERE account_id = $1::bigint
          FOR UPDATE
        `,
        [accountId],
      );

      const bankAccount = accountResult.rows[0];
      if (!bankAccount) {
        throw new NotFoundError("Bank account not found");
      }

      lockedAccounts.set(accountId, bankAccount);
    }

    for (const bankAccount of lockedAccounts.values()) {
      if (bankAccount.status !== "ACTIVE") {
        throw new ConflictError("Bank account is not active");
      }
    }

    for (const ownerId of sortedOwnerIds) {
      const lockedUser = lockedUsers.get(ownerId)!;

      if (lockedUser.status !== "ACTIVE") {
        throw new ConflictError("Account owner is not active");
      }

      const customerResult = await client.query<{
        approval_status: "PENDING" | "APPROVED" | "REJECTED";
      }>(
        `
          SELECT approval_status
          FROM customers
          WHERE user_id = $1::bigint
          LIMIT 1
        `,
        [ownerId],
      );

      const customer = customerResult.rows[0];
      if (!customer) {
        throw new InternalServerError("Customer not found for bank account");
      }

      if (customer.approval_status !== "APPROVED") {
        throw new ConflictError("Customer is not approved");
      }
    }

    const totalMinor = amountMinor + feeMinor;
    const resultingBalances = new Map<string, bigint>();

    if (debitAccountId) {
      const debitAccount = lockedAccounts.get(debitAccountId)!;
      const debitBalanceMinor = parseDbMoneyToMinor(debitAccount.balance);

      if (debitBalanceMinor < amountMinor) {
        throw new ConflictError("Insufficient balance");
      }

      resultingBalances.set(debitAccountId, debitBalanceMinor - amountMinor);
    }

    if (creditAccountId) {
      const creditAccount = lockedAccounts.get(creditAccountId)!;
      const creditBalanceMinor = parseDbMoneyToMinor(creditAccount.balance);
      const resultingBalanceMinor = creditBalanceMinor + totalMinor;

      if (resultingBalanceMinor > MAX_MINOR_UNITS) {
        throw new ConflictError(
          "Resulting balance exceeds the maximum allowed amount",
        );
      }

      resultingBalances.set(creditAccountId, resultingBalanceMinor);
    }

    let journalLines: JournalLineInput[];

    if (originalKind === "DEPOSIT") {
      journalLines = [
        {
          ledgerAccountId: customerDepositsLedgerAccountId,
          bankAccountId: debitAccountId,
          debitMinor: amountMinor,
          creditMinor: 0n,
        },
        {
          ledgerAccountId: bankCashLedgerAccountId!,
          bankAccountId: null,
          debitMinor: 0n,
          creditMinor: amountMinor,
        },
      ];
    } else if (originalKind === "WITHDRAWAL") {
      journalLines = [
        {
          ledgerAccountId: bankCashLedgerAccountId!,
          bankAccountId: null,
          debitMinor: amountMinor,
          creditMinor: 0n,
        },
      ];

      if (feeMinor > 0n) {
        journalLines.push({
          ledgerAccountId: ledgerAccountIds.get(
            WITHDRAWAL_FEE_REVENUE_LEDGER_CODE,
          )!,
          bankAccountId: null,
          debitMinor: feeMinor,
          creditMinor: 0n,
        });
      }

      journalLines.push({
        ledgerAccountId: customerDepositsLedgerAccountId,
        bankAccountId: creditAccountId,
        debitMinor: 0n,
        creditMinor: totalMinor,
      });
    } else {
      journalLines = [
        {
          ledgerAccountId: customerDepositsLedgerAccountId,
          bankAccountId: debitAccountId,
          debitMinor: amountMinor,
          creditMinor: 0n,
        },
      ];

      if (feeMinor > 0n) {
        journalLines.push({
          ledgerAccountId: ledgerAccountIds.get(
            TRANSFER_FEE_REVENUE_LEDGER_CODE,
          )!,
          bankAccountId: null,
          debitMinor: feeMinor,
          creditMinor: 0n,
        });
      }

      journalLines.push({
        ledgerAccountId: customerDepositsLedgerAccountId,
        bankAccountId: creditAccountId,
        debitMinor: 0n,
        creditMinor: totalMinor,
      });
    }

    assertBalancedJournalLines(journalLines);

    for (const accountId of sortedAccountIds) {
      await client.query(
        `
          UPDATE bank_accounts
          SET balance = $1::numeric(15,2)
          WHERE account_id = $2::bigint
        `,
        [formatMinorToDecimal(resultingBalances.get(accountId)!), accountId],
      );
    }

    const journalDescription = `Reversal of transaction ${input.originalTransactionId}: ${input.reason}`;

    const transactionResult = await client.query<TransactionRow>(
      `
        INSERT INTO transactions (
          transaction_type_id,
          source_account_id,
          destination_account_id,
          initiated_by_user_id,
          processed_by_employee_id,
          amount,
          fee_amount,
          status,
          reference_transaction_id,
          idempotency_key,
          description,
          completed_at
        )
        VALUES (
          $1::bigint,
          $2::bigint,
          $3::bigint,
          $4::bigint,
          $5::bigint,
          $6::numeric(15,2),
          $7::numeric(15,2),
          'COMPLETED',
          $8::bigint,
          $9::uuid,
          $10,
          CURRENT_TIMESTAMP
        )
        RETURNING
          transaction_id::text AS transaction_id,
          transaction_type_id::text AS transaction_type_id,
          source_account_id::text AS source_account_id,
          destination_account_id::text AS destination_account_id,
          initiated_by_user_id::text AS initiated_by_user_id,
          processed_by_employee_id::text AS processed_by_employee_id,
          amount::text AS amount,
          fee_amount::text AS fee_amount,
          status,
          reference_transaction_id::text AS reference_transaction_id,
          idempotency_key::text AS idempotency_key,
          description,
          created_at,
          completed_at
      `,
      [
        reversalTransactionType.transaction_type_id,
        originalTransaction.destination_account_id,
        originalTransaction.source_account_id,
        input.employeeUserId,
        employeeId,
        formatMinorToDecimal(amountMinor),
        formatMinorToDecimal(feeMinor),
        input.originalTransactionId,
        input.idempotencyKey,
        input.reason,
      ],
    );

    const insertedTransaction = transactionResult.rows[0];
    if (!insertedTransaction) {
      throw new InternalServerError("Failed to create transaction");
    }

    const journalEntryResult = await client.query<{
      journal_entry_id: string;
    }>(
      `
        INSERT INTO journal_entries (
          transaction_id,
          description
        )
        VALUES ($1::bigint, $2)
        RETURNING journal_entry_id::text AS journal_entry_id
      `,
      [insertedTransaction.transaction_id, journalDescription],
    );

    const journalEntry = journalEntryResult.rows[0];
    if (!journalEntry) {
      throw new InternalServerError("Failed to create journal entry");
    }

    for (const line of journalLines) {
      await client.query(
        `
          INSERT INTO journal_entry_lines (
            journal_entry_id,
            ledger_account_id,
            bank_account_id,
            debit,
            credit
          )
          VALUES (
            $1::bigint,
            $2::bigint,
            $3::bigint,
            $4::numeric(15,2),
            $5::numeric(15,2)
          )
        `,
        [
          journalEntry.journal_entry_id,
          line.ledgerAccountId,
          line.bankAccountId,
          formatMinorToDecimal(line.debitMinor),
          formatMinorToDecimal(line.creditMinor),
        ],
      );
    }

    const statusUpdateResult = await client.query(
      `
        UPDATE transactions
        SET status = 'REVERSED'
        WHERE transaction_id = $1::bigint
          AND status = 'COMPLETED'
      `,
      [input.originalTransactionId],
    );

    if (statusUpdateResult.rowCount !== 1) {
      throw new ConflictError("Transaction has already been reversed");
    }

    const details = {
      transaction_id: insertedTransaction.transaction_id,
      transaction_type: "REVERSAL",
      original_transaction_id: input.originalTransactionId,
      original_transaction_type: originalKind,
      source_account_id: insertedTransaction.source_account_id,
      destination_account_id: insertedTransaction.destination_account_id,
      initiated_by_user_id: input.employeeUserId,
      processed_by_employee_id: employeeId,
      amount: formatMinorToDecimal(amountMinor),
      fee_amount: formatMinorToDecimal(feeMinor),
      total_amount: formatMinorToDecimal(totalMinor),
      reason: input.reason,
      description: input.reason,
      debit_account_id: debitAccountId,
      credit_account_id: creditAccountId,
      resulting_debit_balance: debitAccountId
        ? formatMinorToDecimal(resultingBalances.get(debitAccountId)!)
        : null,
      resulting_credit_balance: creditAccountId
        ? formatMinorToDecimal(resultingBalances.get(creditAccountId)!)
        : null,
      idempotency_key: input.idempotencyKey,
    };

    await client.query(
      `
        INSERT INTO audit_logs (
          user_id,
          action,
          entity_type,
          entity_id,
          details
        )
        VALUES (
          $1::bigint,
          'TRANSACTION_REVERSED',
          'TRANSACTIONS',
          $2::bigint,
          $3::jsonb
        )
      `,
      [
        input.employeeUserId,
        insertedTransaction.transaction_id,
        JSON.stringify(details),
      ],
    );

    await client.query("COMMIT");

    return {
      transaction: mapTransactionRow(insertedTransaction, "REVERSAL"),
      replayed: false,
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

const executeReversalTransactionWithRecovery = async (
  input: ReversalTransactionRepositoryInput,
): Promise<ReversalTransactionResult> => {
  const failureContext: FailedFinancialAttemptContext = {
    accountId: null,
    attemptedAmountMinor: null,
  };

  try {
    return await executeReversalTransaction(input, failureContext);
  } catch (error) {
    if (
      error instanceof DatabaseError &&
      error.code === "23505" &&
      (error.constraint === "uq_transactions_idempotency" ||
        error.constraint === "uq_transactions_single_reversal_reference")
    ) {
      try {
        const transactionTypeResult = await pool.query<TransactionTypeRow>(
          `
            SELECT
              transaction_type_id::text AS transaction_type_id,
              name
            FROM transaction_types
            WHERE name = 'REVERSAL'
            LIMIT 1
          `,
        );

        const transactionType = transactionTypeResult.rows[0];
        if (!transactionType) {
          throw error;
        }

        const existingResult = await pool.query<TransactionRow>(
          EXISTING_TRANSACTION_SQL,
          [input.employeeUserId, input.idempotencyKey],
        );

        const existingTransaction = existingResult.rows[0];
        if (existingTransaction) {
          if (
            !isSameReversalRequest(
              existingTransaction,
              transactionType.transaction_type_id,
              input,
            )
          ) {
            throw new ConflictError(IDEMPOTENCY_CONFLICT_MESSAGE);
          }

          return {
            transaction: mapTransactionRow(existingTransaction, "REVERSAL"),
            replayed: true,
          };
        }

        if (error.constraint === "uq_transactions_single_reversal_reference") {
          throw new ConflictError("Transaction has already been reversed");
        }

        throw error;
      } catch (recoveryError) {
        await logFailedFinancialAttemptSafely(
          "REVERSAL",
          input.employeeUserId,
          failureContext,
          input.ipAddress,
          recoveryError,
        );
        throw recoveryError;
      }
    }

    await logFailedFinancialAttemptSafely(
      "REVERSAL",
      input.employeeUserId,
      failureContext,
      input.ipAddress,
      error,
    );
    throw error;
  }
};

export const createReversalTransaction = async (
  input: ReversalTransactionRepositoryInput,
): Promise<ReversalTransactionResult> => {
  return executeReversalTransactionWithRecovery(input);
};

export interface TransactionListItem {
  transaction_id: string;
  transaction_type: string;
  status: string;
  source_account_id: string | null;
  destination_account_id: string | null;
  amount: string;
  fee_amount: string;
  total_amount: string;
  description: string | null;
  created_at: Date;
  completed_at: Date | null;
}

export interface TransactionDetailsRecord extends TransactionListItem {
  reference_transaction_id: string | null;
  initiated_by_user_id: string;
  processed_by_employee_id: string | null;
}

export interface ListTransactionsRepositoryInput {
  customerScopeId: string | null;
  accountId: string | null;
  transactionType: string | null;
  status: string | null;
  from: string | null;
  to: string | null;
  limit: number;
  offset: number;
  order: "asc" | "desc";
}

export interface FindTransactionByIdRepositoryInput {
  transactionId: string;
  customerScopeId: string | null;
}

interface TransactionListRow {
  transaction_id: string;
  transaction_type: string;
  status: string;
  source_account_id: string | null;
  destination_account_id: string | null;
  amount: string;
  fee_amount: string;
  description: string | null;
  created_at: Date;
  completed_at: Date | null;
}

interface TransactionDetailsRow extends TransactionListRow {
  reference_transaction_id: string | null;
  initiated_by_user_id: string;
  processed_by_employee_id: string | null;
}

interface TransactionCountRow {
  total_items: number;
}

const TRANSACTION_FILTER_WHERE = `
  WHERE ($1::bigint IS NULL OR src.customer_id = $1::bigint OR dst.customer_id = $1::bigint)
    AND ($2::bigint IS NULL OR t.source_account_id = $2::bigint OR t.destination_account_id = $2::bigint)
    AND ($3::text IS NULL OR tt.name = $3)
    AND ($4::transaction_status IS NULL OR t.status = $4::transaction_status)
    AND ($5::timestamptz IS NULL OR t.created_at >= $5::timestamptz)
    AND ($6::timestamptz IS NULL OR t.created_at <= $6::timestamptz)
`;

const TRANSACTION_JOINS = `
  FROM transactions AS t
  INNER JOIN transaction_types AS tt ON tt.transaction_type_id = t.transaction_type_id
  LEFT JOIN bank_accounts AS src ON src.account_id = t.source_account_id
  LEFT JOIN bank_accounts AS dst ON dst.account_id = t.destination_account_id
`;

const mapTransactionListRow = (
  row: TransactionListRow,
): TransactionListItem => {
  const amountMinor = parseDbMoneyToMinor(row.amount);
  const feeMinor = parseDbMoneyToMinor(row.fee_amount);

  return {
    transaction_id: row.transaction_id,
    transaction_type: row.transaction_type,
    status: row.status,
    source_account_id: row.source_account_id,
    destination_account_id: row.destination_account_id,
    amount: formatMinorToDecimal(amountMinor),
    fee_amount: formatMinorToDecimal(feeMinor),
    total_amount: formatMinorToDecimal(amountMinor + feeMinor),
    description: row.description,
    created_at: row.created_at,
    completed_at: row.completed_at,
  };
};

const mapTransactionDetailsRow = (
  row: TransactionDetailsRow,
): TransactionDetailsRecord => {
  return {
    ...mapTransactionListRow(row),
    reference_transaction_id: row.reference_transaction_id,
    initiated_by_user_id: row.initiated_by_user_id,
    processed_by_employee_id: row.processed_by_employee_id,
  };
};

export const listTransactions = async (
  input: ListTransactionsRepositoryInput,
): Promise<{ items: TransactionListItem[]; totalItems: number }> => {
  const filterParams = [
    input.customerScopeId,
    input.accountId,
    input.transactionType,
    input.status,
    input.from,
    input.to,
  ];

  const countResult = await pool.query<TransactionCountRow>(
    `
      SELECT COUNT(*)::int AS total_items
      ${TRANSACTION_JOINS}
      ${TRANSACTION_FILTER_WHERE}
    `,
    filterParams,
  );

  const itemsResult = await pool.query<TransactionListRow>(
    `
      SELECT
        t.transaction_id::text AS transaction_id,
        tt.name AS transaction_type,
        t.status,
        t.source_account_id::text AS source_account_id,
        t.destination_account_id::text AS destination_account_id,
        t.amount::text AS amount,
        t.fee_amount::text AS fee_amount,
        t.description,
        t.created_at,
        t.completed_at
      ${TRANSACTION_JOINS}
      ${TRANSACTION_FILTER_WHERE}
      ORDER BY
        CASE WHEN $9 = 'asc' THEN t.created_at END ASC,
        CASE WHEN $9 = 'asc' THEN t.transaction_id END ASC,
        CASE WHEN $9 = 'desc' THEN t.created_at END DESC,
        CASE WHEN $9 = 'desc' THEN t.transaction_id END DESC
      LIMIT $7 OFFSET $8
    `,
    [...filterParams, input.limit, input.offset, input.order],
  );

  return {
    items: itemsResult.rows.map(mapTransactionListRow),
    totalItems: countResult.rows[0]?.total_items ?? 0,
  };
};

export const findTransactionById = async (
  input: FindTransactionByIdRepositoryInput,
): Promise<TransactionDetailsRecord | null> => {
  const result = await pool.query<TransactionDetailsRow>(
    `
      SELECT
        t.transaction_id::text AS transaction_id,
        tt.name AS transaction_type,
        t.status,
        t.source_account_id::text AS source_account_id,
        t.destination_account_id::text AS destination_account_id,
        t.amount::text AS amount,
        t.fee_amount::text AS fee_amount,
        t.reference_transaction_id::text AS reference_transaction_id,
        t.initiated_by_user_id::text AS initiated_by_user_id,
        t.processed_by_employee_id::text AS processed_by_employee_id,
        t.description,
        t.created_at,
        t.completed_at
      ${TRANSACTION_JOINS}
      WHERE t.transaction_id = $1::bigint
        AND ($2::bigint IS NULL OR src.customer_id = $2::bigint OR dst.customer_id = $2::bigint)
      LIMIT 1
    `,
    [input.transactionId, input.customerScopeId],
  );

  const row = result.rows[0];
  return row ? mapTransactionDetailsRow(row) : null;
};
