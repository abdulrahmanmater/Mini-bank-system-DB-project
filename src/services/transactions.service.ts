import { BadRequestError } from "../errors/bad-request-error";
import {
  createDepositTransaction,
  createTransferTransaction,
  createWithdrawalTransaction,
  type CashTransactionResult,
  type TransferTransactionResult,
} from "../repositories/transactions.repository";
import type { TransferAmountMode } from "../validators/transactions.validator";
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
  });
};

export interface CreateWithdrawalInput {
  sourceAccountId: string;
  amount: string;
  description?: string | null;
  idempotencyKey: string;
  employeeUserId: string;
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
  });
};
