import { z } from "zod";

import { parseDecimalToMinor } from "../utils/money";

const POSITIVE_INTEGER_STRING_REGEX = /^[1-9]\d*$/;
const MAX_POSTGRES_BIGINT = 9223372036854775807n;

const isValidPositiveBigInt = (value: string): boolean => {
  if (!POSITIVE_INTEGER_STRING_REGEX.test(value)) {
    return false;
  }

  return BigInt(value) <= MAX_POSTGRES_BIGINT;
};

const positiveBigIntSchema = (message: string) =>
  z.string().refine(isValidPositiveBigInt, message);

const amountSchema = z
  .string()
  .min(1, "Amount is required")
  .max(50, "Invalid amount")
  .refine((value) => {
    const minor = parseDecimalToMinor(value);
    return minor !== null && minor > 0n;
  }, "Amount must be a positive decimal string with at most two decimal places");

const descriptionSchema = z
  .string()
  .nullable()
  .optional()
  .transform((value) => {
    if (value === null || value === undefined) {
      return null;
    }

    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine(
    (value) => value === null || value.length <= 255,
    "Description must not exceed 255 characters",
  );

export const createDepositSchema = z.object({
  body: z
    .object({
      destination_account_id: positiveBigIntSchema(
        "Invalid destination account ID",
      ),
      amount: amountSchema,
      description: descriptionSchema,
    })
    .strict(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type CreateDepositBody = z.infer<typeof createDepositSchema>["body"];

export const createWithdrawalSchema = z.object({
  body: z
    .object({
      source_account_id: positiveBigIntSchema("Invalid source account ID"),
      amount: amountSchema,
      description: descriptionSchema,
    })
    .strict(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type CreateWithdrawalBody = z.infer<
  typeof createWithdrawalSchema
>["body"];

export const transferAmountModeSchema = z.enum([
  "RECIPIENT_AMOUNT",
  "TOTAL_DEBIT",
]);

export const createTransferSchema = z.object({
  body: z
    .object({
      source_account_id: positiveBigIntSchema("Invalid source account ID"),
      destination_account_id: positiveBigIntSchema(
        "Invalid destination account ID",
      ),
      amount: amountSchema,
      amount_mode: transferAmountModeSchema,
      description: descriptionSchema,
    })
    .strict()
    .refine(
      (body) => body.source_account_id !== body.destination_account_id,
      {
        message: "Source and destination accounts must differ",
        path: ["destination_account_id"],
      },
    ),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type CreateTransferBody = z.infer<typeof createTransferSchema>["body"];
export type TransferAmountMode = z.infer<typeof transferAmountModeSchema>;

export const transactionTypeSchema = z.enum([
  "DEPOSIT",
  "WITHDRAWAL",
  "TRANSFER",
  "REVERSAL",
]);

export type TransactionTypeFilter = z.infer<typeof transactionTypeSchema>;

export const transactionStatusSchema = z.enum([
  "PENDING",
  "COMPLETED",
  "FAILED",
  "REVERSED",
]);

export type TransactionStatusFilter = z.infer<
  typeof transactionStatusSchema
>;

const listTransactionsQuerySchema = z
  .object({
    account_id: positiveBigIntSchema("Invalid account ID").optional(),
    transaction_type: transactionTypeSchema.optional(),
    status: transactionStatusSchema.optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
    sort: z.enum(["created_at"]).default("created_at"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (query) =>
      !query.from || !query.to || Date.parse(query.from) <= Date.parse(query.to),
    {
      message: "'from' must be less than or equal to 'to'",
      path: ["to"],
    },
  );

export const listTransactionsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listTransactionsQuerySchema,
});

export type ListTransactionsQuery = z.infer<
  typeof listTransactionsSchema
>["query"];

export const getTransactionSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    transaction_id: positiveBigIntSchema("Invalid transaction ID"),
  }),
  query: z.object({}).optional(),
});

export type GetTransactionParams = z.infer<
  typeof getTransactionSchema
>["params"];

const reasonSchema = z
  .string()
  .transform((value) => value.trim())
  .refine(
    (value) => value.length >= 1 && value.length <= 255,
    "Reason must be between 1 and 255 characters",
  );

export const reverseTransactionSchema = z.object({
  body: z
    .object({
      reason: reasonSchema,
    })
    .strict(),
  params: z.object({
    transaction_id: positiveBigIntSchema("Invalid transaction ID"),
  }),
  query: z.object({}).optional(),
});

export type ReverseTransactionBody = z.infer<
  typeof reverseTransactionSchema
>["body"];
export type ReverseTransactionParams = z.infer<
  typeof reverseTransactionSchema
>["params"];
