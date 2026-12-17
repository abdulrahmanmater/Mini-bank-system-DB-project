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

export const auditEntityTypeSchema = z.enum([
  "USERS",
  "CUSTOMERS",
  "EMPLOYEES",
  "BANK_ACCOUNTS",
  "TRANSACTIONS",
  "FEES",
  "TRANSACTION_LIMITS",
]);

export type AuditEntityType = z.infer<typeof auditEntityTypeSchema>;

export const auditLogSortFieldSchema = z.enum(["created_at"]);

export type AuditLogSortField = z.infer<typeof auditLogSortFieldSchema>;

export const listAuditLogsQuerySchema = z
  .object({
    actor_user_id: positiveBigIntSchema("Invalid actor user ID").optional(),
    action: z.string().max(100, "Action must not exceed 100 characters").optional(),
    entity_type: auditEntityTypeSchema.optional(),
    entity_id: positiveBigIntSchema("Invalid entity ID").optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
    sort: auditLogSortFieldSchema.default("created_at"),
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

export const listAuditLogsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listAuditLogsQuerySchema,
});

export type ListAuditLogsQuery = z.infer<
  typeof listAuditLogsSchema
>["query"];
