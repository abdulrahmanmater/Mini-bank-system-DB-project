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
