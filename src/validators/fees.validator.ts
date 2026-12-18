import { z } from "zod";

export const listFeesSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type ListFeesQuery = z.infer<typeof listFeesSchema>["query"];
