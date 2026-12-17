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

export const reportEmployeeSortFieldSchema = z.enum([
  "total_activity",
  "employee_id",
  "employee_number",
  "employee_name",
  "employee_role",
  "employee_status",
  "first_activity_at",
  "last_activity_at",
]);

export type ReportEmployeeSortField = z.infer<
  typeof reportEmployeeSortFieldSchema
>;

export const listEmployeeActivityQuerySchema = z
  .object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
    employee_id: positiveBigIntSchema("Invalid employee ID").optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
    sort: reportEmployeeSortFieldSchema.default("total_activity"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .refine(
    (query) => Date.parse(query.from) < Date.parse(query.to),
    {
      message: "'from' must be less than 'to'",
      path: ["to"],
    },
  );

export const listEmployeeActivitySchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listEmployeeActivityQuerySchema,
});

export type ListEmployeeActivityQuery = z.infer<
  typeof listEmployeeActivitySchema
>["query"];
