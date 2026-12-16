import { z } from "zod";

export const customerApprovalStatusSchema = z.enum([
  "PENDING",
  "APPROVED",
  "REJECTED",
]);

export type CustomerApprovalStatus = z.infer<
  typeof customerApprovalStatusSchema
>;

export const customerUserStatusSchema = z.enum(["ACTIVE", "SUSPENDED"]);

export type CustomerUserStatus = z.infer<typeof customerUserStatusSchema>;

const listCustomersQuerySchema = z.object({
  approval_status: customerApprovalStatusSchema.optional(),
  status: customerUserStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["created_at"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const listCustomersSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listCustomersQuerySchema,
});

export type ListCustomersQuery = z.infer<typeof listCustomersSchema>["query"];

const POSITIVE_INTEGER_STRING_REGEX = /^[1-9]\d*$/;
const MAX_POSTGRES_BIGINT = 9223372036854775807n;

const isValidCustomerId = (value: string): boolean => {
  if (!POSITIVE_INTEGER_STRING_REGEX.test(value)) {
    return false;
  }

  return BigInt(value) <= MAX_POSTGRES_BIGINT;
};

const customerIdSchema = z
  .string()
  .refine(isValidCustomerId, "Invalid customer ID");

export const getCustomerSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    customer_id: customerIdSchema,
  }),
  query: z.object({}).optional(),
});

export type GetCustomerParams = z.infer<typeof getCustomerSchema>["params"];

export const reviewCustomerSchema = z.object({
  body: z
    .object({
      approval_status: z.enum(["APPROVED", "REJECTED"]),
    })
    .strict(),
  params: z.object({
    customer_id: customerIdSchema,
  }),
  query: z.object({}).optional(),
});

export type ReviewCustomerBody = z.infer<typeof reviewCustomerSchema>["body"];
export type ReviewCustomerParams = z.infer<typeof reviewCustomerSchema>["params"];

const customerStatusReasonSchema = z
  .string()
  .trim()
  .min(1, "Reason must not be empty")
  .max(255, "Reason must not exceed 255 characters");

export const updateCustomerStatusSchema = z.object({
  body: z.discriminatedUnion("status", [
    z
      .object({
        status: z.literal("SUSPENDED"),
        reason: customerStatusReasonSchema,
      })
      .strict(),
    z
      .object({
        status: z.literal("ACTIVE"),
        reason: customerStatusReasonSchema.optional(),
      })
      .strict(),
  ]),
  params: z.object({
    customer_id: customerIdSchema,
  }),
  query: z.object({}).optional(),
});

export type UpdateCustomerStatusBody = z.infer<
  typeof updateCustomerStatusSchema
>["body"];
export type UpdateCustomerStatusParams = z.infer<
  typeof updateCustomerStatusSchema
>["params"];
