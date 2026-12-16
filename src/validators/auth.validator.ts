import { z } from "zod";

export const isValidCalendarDate = (value: string): boolean => {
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

export const isValidDateOfBirth = (
  value: string,
  now: Date = new Date(),
): boolean => {
  if (!isValidCalendarDate(value)) {
    return false;
  }

  return value <= now.toISOString().slice(0, 10);
};

const MAX_PASSWORD_BYTES = 72;

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES,
    "Password must not exceed 72 bytes",
  );

export const registerCustomerSchema = z.object({
  body: z.object({
    full_name: z.string().trim().min(1).max(100),
    email: z.string().trim().toLowerCase().email().max(255),
    password: passwordSchema,
    phone: z.string().trim().min(1).max(20),
    national_id: z.string().trim().min(1).max(20),
    date_of_birth: z
      .string()
      .refine(
        (value) => isValidDateOfBirth(value),
        "date_of_birth must be a valid YYYY-MM-DD date not in the future",
      ),
    address: z.string().trim().min(1),
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>["body"];

export const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().email().max(255),
    password: passwordSchema,
  }),
  params: z.object({}).optional(),
  query: z.object({}).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>["body"];
