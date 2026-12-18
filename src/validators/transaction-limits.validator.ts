import { z } from "zod";

export const listTransactionLimitsSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type ListTransactionLimitsQuery = z.infer<
  typeof listTransactionLimitsSchema
>["query"];
