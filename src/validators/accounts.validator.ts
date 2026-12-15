import { z } from "zod";

import { AccountStatus } from "../constants/status";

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

export const accountStatusSchema = z.nativeEnum(AccountStatus);

export const createAccountSchema = z.object({
  body: z
    .object({
      customer_id: positiveBigIntSchema("Invalid customer ID"),
      account_type_id: positiveBigIntSchema("Invalid account type ID"),
    })
    .strict(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type CreateAccountBody = z.infer<typeof createAccountSchema>["body"];

const listAccountsQuerySchema = z.object({
  customer_id: positiveBigIntSchema("Invalid customer ID").optional(),
  status: accountStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["opened_at"]).default("opened_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const listAccountsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listAccountsQuerySchema,
});

export type ListAccountsQuery = z.infer<typeof listAccountsSchema>["query"];

export const getAccountSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    account_id: positiveBigIntSchema("Invalid account ID"),
  }),
  query: z.object({}).optional(),
});

export type GetAccountParams = z.infer<typeof getAccountSchema>["params"];

export const updateAccountStatusSchema = z.object({
  body: z
    .object({
      status: accountStatusSchema,
    })
    .strict(),
  params: z.object({
    account_id: positiveBigIntSchema("Invalid account ID"),
  }),
  query: z.object({}).optional(),
});

export type UpdateAccountStatusBody = z.infer<
  typeof updateAccountStatusSchema
>["body"];
export type UpdateAccountStatusParams = z.infer<
  typeof updateAccountStatusSchema
>["params"];
