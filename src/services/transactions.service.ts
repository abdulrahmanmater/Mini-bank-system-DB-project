import { UserRole } from "../constants/status";
import { BadRequestError } from "../errors/bad-request-error";
import { NotFoundError } from "../errors/not-found-error";
import { findBankAccountById } from "../repositories/accounts.repository";
import {
  createDepositTransaction,
  createReversalTransaction,
  createTransferTransaction,
  createWithdrawalTransaction,
  findTransactionById,
  listTransactions as listTransactionsInRepository,
  type CashTransactionResult,
  type ReversalTransactionResult,
  type TransactionDetailsRecord,
  type TransactionListItem,
  type TransferTransactionResult,
} from "../repositories/transactions.repository";
import type {
  ListTransactionsQuery,
  TransferAmountMode,
} from "../validators/transactions.validator";
import { parseDecimalToMinor } from "../utils/money";

const IDEMPOTENCY_KEY_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-9][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const assertValidIdempotencyKey = (value: unknown): string => {
  if (typeof value !== "string" || !IDEMPOTENCY_KEY_REGEX.test(value)) {
    throw new BadRequestError(
      "Invalid or missing Idempotency-Key header",
      [
        {
          field: "headers.idempotency-key",
          message: "Idempotency-Key header must be a UUID",
        },
      ],
    );
  }

  return value;
};

const normalizeDescription = (
  value: string | null | undefined,
): string | null => {
  if (value === null || value === undefined) {
    return null;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return null;
  }

  if (trimmed.length > 255) {
    throw new BadRequestError("Validation failed", [
      {
        field: "body.description",
        message: "Description must not exceed 255 characters",
      },
    ]);
  }

  return trimmed;
};

const parseAmountMinor = (value: string): bigint => {
  const amountMinor = parseDecimalToMinor(value);

  if (amountMinor === null || amountMinor <= 0n) {
    throw new BadRequestError("Validation failed", [
      {
        field: "body.amount",
        message:
          "Amount must be a positive decimal string with at most two decimal places",
      },
    ]);
  }

  return amountMinor;
};

export interface CreateDepositInput {
  destinationAccountId: string;
  amount: string;
  description?: string | null;
  idempotencyKey: string;
  employeeUserId: string;
  ipAddress?: string | null;
}

export const createDeposit = async (
  input: CreateDepositInput,
): Promise<CashTransactionResult> => {
  return createDepositTransaction({
    accountId: input.destinationAccountId,
    amountMinor: parseAmountMinor(input.amount),
    description: normalizeDescription(input.description),
    idempotencyKey: assertValidIdempotencyKey(input.idempotencyKey),
    employeeUserId: input.employeeUserId,
    ipAddress: input.ipAddress ?? null,
  });
};

export interface CreateWithdrawalInput {
  sourceAccountId: string;
  amount: string;
  description?: string | null;
  idempotencyKey: string;
  employeeUserId: string;
  ipAddress?: string | null;
}

export const createWithdrawal = async (
  input: CreateWithdrawalInput,
): Promise<CashTransactionResult> => {
  return createWithdrawalTransaction({
    accountId: input.sourceAccountId,
    amountMinor: parseAmountMinor(input.amount),
    description: normalizeDescription(input.description),
    idempotencyKey: assertValidIdempotencyKey(input.idempotencyKey),
    employeeUserId: input.employeeUserId,
    ipAddress: input.ipAddress ?? null,
  });
};

export interface CreateTransferInput {
  sourceAccountId: string;
  destinationAccountId: string;
  amount: string;
  amountMode: TransferAmountMode;
  description?: string | null;
  idempotencyKey: string;
  customerUserId: string;
  ipAddress?: string | null;
}

export const createTransfer = async (
  input: CreateTransferInput,
): Promise<TransferTransactionResult> => {
  return createTransferTransaction({
    sourceAccountId: input.sourceAccountId,
    destinationAccountId: input.destinationAccountId,
    requestedMinor: parseAmountMinor(input.amount),
    amountMode: input.amountMode,
    description: normalizeDescription(input.description),
    idempotencyKey: assertValidIdempotencyKey(input.idempotencyKey),
    customerUserId: input.customerUserId,
    ipAddress: input.ipAddress ?? null,
  });
};

export interface CreateReversalInput {
  originalTransactionId: string;
  reason: string;
  idempotencyKey: string;
  employeeUserId: string;
  ipAddress?: string | null;
}

const normalizeReason = (value: string): string => {
  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > 255) {
    throw new BadRequestError("Validation failed", [
      {
        field: "body.reason",
        message: "Reason must be between 1 and 255 characters",
      },
    ]);
  }

  return trimmed;
};

export const createReversal = async (
  input: CreateReversalInput,
): Promise<ReversalTransactionResult> => {
  return createReversalTransaction({
    originalTransactionId: input.originalTransactionId,
    reason: normalizeReason(input.reason),
    idempotencyKey: assertValidIdempotencyKey(input.idempotencyKey),
    employeeUserId: input.employeeUserId,
    ipAddress: input.ipAddress ?? null,
  });
};

export interface TransactionPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface TransactionListResult {
  items: TransactionListItem[];
  pagination: TransactionPagination;
}

export interface TransactionRequester {
  id: string;
  role: UserRole;
}

export const listTransactions = async (
  query: ListTransactionsQuery,
  requester: TransactionRequester,
): Promise<TransactionListResult> => {
  if (requester.role === UserRole.CUSTOMER && query.account_id) {
    const account = await findBankAccountById(query.account_id);

    if (!account || account.customer_id !== requester.id) {
      return {
        items: [],
        pagination: {
          page: query.page,
          page_size: query.page_size,
          total_items: 0,
          total_pages: 0,
        },
      };
    }
  }

  const { items, totalItems } = await listTransactionsInRepository({
    customerScopeId:
      requester.role === UserRole.CUSTOMER ? requester.id : null,
    accountId: query.account_id ?? null,
    transactionType: query.transaction_type ?? null,
    status: query.status ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
    limit: query.page_size,
    offset: (query.page - 1) * query.page_size,
    order: query.order,
  });

  return {
    items,
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total_items: totalItems,
      total_pages:
        totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
    },
  };
};

export type TransactionDetailsResult =
  | TransactionDetailsRecord
  | Omit<
      TransactionDetailsRecord,
      "initiated_by_user_id" | "processed_by_employee_id"
    >;

export const getTransactionById = async (
  transactionId: string,
  requester: TransactionRequester,
): Promise<TransactionDetailsResult> => {
  const transaction = await findTransactionById({
    transactionId,
    customerScopeId:
      requester.role === UserRole.CUSTOMER ? requester.id : null,
  });

  if (!transaction) {
    throw new NotFoundError("Transaction not found");
  }

  if (requester.role === UserRole.CUSTOMER) {
    const {
      initiated_by_user_id: _initiatedByUserId,
      processed_by_employee_id: _processedByEmployeeId,
      ...customerTransaction
    } = transaction;

    return customerTransaction;
  }

  return transaction;
};
