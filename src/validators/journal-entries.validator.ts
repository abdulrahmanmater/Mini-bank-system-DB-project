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

const journalEntryTransactionTypeSchema = z.enum([
  "DEPOSIT",
  "WITHDRAWAL",
  "TRANSFER",
  "REVERSAL",
]);

export type JournalEntryTransactionTypeFilter = z.infer<
  typeof journalEntryTransactionTypeSchema
>;

export const listJournalEntriesQuerySchema = z
  .object({
    transaction_id: positiveBigIntSchema("Invalid transaction ID").optional(),
    transaction_type: journalEntryTransactionTypeSchema.optional(),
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

export const listJournalEntriesSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listJournalEntriesQuerySchema,
});

export type ListJournalEntriesQuery = z.infer<
  typeof listJournalEntriesSchema
>["query"];

export const getJournalEntrySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    journal_entry_id: positiveBigIntSchema("Invalid journal entry ID"),
  }),
  query: z.object({}).optional(),
});

export type GetJournalEntryParams = z.infer<
  typeof getJournalEntrySchema
>["params"];
