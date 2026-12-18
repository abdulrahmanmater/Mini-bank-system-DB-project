import { z } from "zod";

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

const failedAttemptTypeSchema = z.enum(["LOGIN", "FINANCIAL_TRANSACTION"]);

export type FailedAttemptTypeFilter = z.infer<typeof failedAttemptTypeSchema>;

const financialTransactionTypeSchema = z.enum([
  "DEPOSIT",
  "WITHDRAWAL",
  "TRANSFER",
  "REVERSAL",
]);

export type FinancialTransactionTypeFilter = z.infer<
  typeof financialTransactionTypeSchema
>;

export const listFailedAttemptsQuerySchema = z
  .object({
    attempt_type: failedAttemptTypeSchema.optional(),
    user_id: positiveBigIntSchema("Invalid user ID").optional(),
    transaction_type: financialTransactionTypeSchema.optional(),
    account_id: positiveBigIntSchema("Invalid account ID").optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (query) =>
      query.from === undefined ||
      query.to === undefined ||
      Date.parse(query.from) <= Date.parse(query.to),
    {
      message: "'from' must be less than or equal to 'to'",
      path: ["to"],
    },
  );

export const listFailedAttemptsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listFailedAttemptsQuerySchema,
});

export type ListFailedAttemptsQuery = z.infer<
  typeof listFailedAttemptsSchema
>["query"];
