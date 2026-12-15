import { z } from "zod";

const isValidCalendarDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
};

const MAX_PASSWORD_BYTES = 72;

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES,
    "Password must not exceed 72 bytes",
  );

const POSITIVE_INTEGER_STRING_REGEX = /^[1-9]\d*$/;
const MAX_POSTGRES_BIGINT = 9223372036854775807n;

const isValidEmployeeId = (value: string): boolean => {
  if (!POSITIVE_INTEGER_STRING_REGEX.test(value)) {
    return false;
  }

  return BigInt(value) <= MAX_POSTGRES_BIGINT;
};

const employeeIdSchema = z
  .string()
  .refine(isValidEmployeeId, "Invalid employee ID");

export const employeeRoleSchema = z.enum(["EMPLOYEE", "ADMIN"]);

export const userStatusSchema = z.enum(["ACTIVE", "SUSPENDED"]);

const hireDateSchema = z
  .string()
  .refine(isValidCalendarDate, "hire_date must be a valid YYYY-MM-DD date");

export const createEmployeeSchema = z.object({
  body: z
    .object({
      full_name: z.string().trim().min(1).max(100),
      email: z.string().trim().toLowerCase().email().max(255),
      password: passwordSchema,
      phone: z.string().trim().min(1).max(20),
      role: employeeRoleSchema,
      employee_number: z.string().trim().min(1).max(30),
      job_title: z.string().trim().min(1).max(50),
      hire_date: hireDateSchema,
    })
    .strict(),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type CreateEmployeeBody = z.infer<
  typeof createEmployeeSchema
>["body"];

const listEmployeesQuerySchema = z.object({
  role: employeeRoleSchema.optional(),
  status: userStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["created_at"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const listEmployeesSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({}).optional(),
  query: listEmployeesQuerySchema,
});

export type ListEmployeesQuery = z.infer<
  typeof listEmployeesSchema
>["query"];

export const getEmployeeSchema = z.object({
  body: z.object({}).optional(),
  params: z.object({
    employee_id: employeeIdSchema,
  }),
  query: z.object({}).optional(),
});

export type GetEmployeeParams = z.infer<typeof getEmployeeSchema>["params"];

export const updateEmployeeSchema = z.object({
  body: z
    .object({
      full_name: z.string().trim().min(1).max(100).optional(),
      phone: z.string().trim().min(1).max(20).optional(),
      job_title: z.string().trim().min(1).max(50).optional(),
      hire_date: hireDateSchema.optional(),
    })
    .strict()
    .refine(
      (body) =>
        body.full_name !== undefined ||
        body.phone !== undefined ||
        body.job_title !== undefined ||
        body.hire_date !== undefined,
      "At least one field must be provided",
    ),
  params: z.object({
    employee_id: employeeIdSchema,
  }),
  query: z.object({}).optional(),
});

export type UpdateEmployeeBody = z.infer<
  typeof updateEmployeeSchema
>["body"];
export type UpdateEmployeeParams = z.infer<
  typeof updateEmployeeSchema
>["params"];

export const updateEmployeeStatusSchema = z.object({
  body: z
    .object({
      status: userStatusSchema,
    })
    .strict(),
  params: z.object({
    employee_id: employeeIdSchema,
  }),
  query: z.object({}).optional(),
});

export type UpdateEmployeeStatusBody = z.infer<
  typeof updateEmployeeStatusSchema
>["body"];
export type UpdateEmployeeStatusParams = z.infer<
  typeof updateEmployeeStatusSchema
>["params"];
