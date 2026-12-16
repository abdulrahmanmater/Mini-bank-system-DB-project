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

const statementTransactionTypeSchema = z.enum([
  "DEPOSIT",
  "WITHDRAWAL",
  "TRANSFER",
  "REVERSAL",
]);

export type StatementTransactionTypeFilter = z.infer<
  typeof statementTransactionTypeSchema
>;

const statementStatusSchema = z.enum([
  "PENDING",
  "COMPLETED",
  "FAILED",
  "REVERSED",
]);

export type StatementStatusFilter = z.infer<typeof statementStatusSchema>;

export const statementSchema = z.object({
  params: z.object({
    account_id: positiveBigIntSchema("Invalid account ID"),
  }),
  query: z
    .object({
      from: z.string().datetime({ offset: true }).optional(),
      to: z.string().datetime({ offset: true }).optional(),
      transaction_type: statementTransactionTypeSchema.optional(),
      status: statementStatusSchema.optional(),
      page: z.coerce.number().int().min(1).default(1),
      page_size: z.coerce.number().int().min(1).max(100).default(20),
      order: z.enum(["asc", "desc"]).default("desc"),
    })
    .refine(
      (query) => query.from === undefined || query.to === undefined || Date.parse(query.from) <= Date.parse(query.to),
      {
        message: "'from' must be less than or equal to 'to'",
        path: ["to"],
      },
    ),
  body: z.object({}).optional(),
});

export type StatementQuery = z.infer<typeof statementSchema>["query"];
export type StatementParams = z.infer<typeof statementSchema>["params"];
