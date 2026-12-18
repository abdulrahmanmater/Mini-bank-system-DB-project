import { z } from "zod";

export const listAccountTypesSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type ListAccountTypesQuery = z.infer<
  typeof listAccountTypesSchema
>["query"];
