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

export const createBeneficiarySchema = z.object({
  body: z
    .object({
      beneficiary_account_id: positiveBigIntSchema("Invalid beneficiary account ID"),
      nickname: z.string().max(50).optional(),
    })
    .strict(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type CreateBeneficiaryBody = z.infer<typeof createBeneficiarySchema>["body"];

const listBeneficiariesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["created_at"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const listBeneficiariesSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listBeneficiariesQuerySchema,
});

export type ListBeneficiariesQuery = z.infer<typeof listBeneficiariesSchema>["query"];

export const getBeneficiarySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    beneficiary_id: positiveBigIntSchema("Invalid beneficiary ID"),
  }),
  query: z.object({}).optional(),
});

export type GetBeneficiaryParams = z.infer<typeof getBeneficiarySchema>["params"];

export const updateBeneficiarySchema = z.object({
  body: z
    .object({
      nickname: z.string().max(50).nullable().optional(),
    })
    .strict()
    .refine((data) => Object.keys(data).length > 0, "At least one field must be provided"),
  params: z.object({
    beneficiary_id: positiveBigIntSchema("Invalid beneficiary ID"),
  }),
  query: z.object({}).optional(),
});

export type UpdateBeneficiaryBody = z.infer<typeof updateBeneficiarySchema>["body"];
export type UpdateBeneficiaryParams = z.infer<typeof updateBeneficiarySchema>["params"];

export const deleteBeneficiarySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    beneficiary_id: positiveBigIntSchema("Invalid beneficiary ID"),
  }),
  query: z.object({}).optional(),
});

export type DeleteBeneficiaryParams = z.infer<typeof deleteBeneficiarySchema>["params"];