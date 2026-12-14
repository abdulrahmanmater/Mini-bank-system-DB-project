import { hashPassword } from "../utils/password";
import {
  createCustomerAccount,
  type CreatedCustomerUser,
} from "../repositories/auth.repository";
import type { RegisterCustomerInput } from "../validators/auth.validator";

export const registerCustomer = async (
  input: RegisterCustomerInput,
): Promise<CreatedCustomerUser> => {
  const passwordHash = await hashPassword(input.password);

  return createCustomerAccount(input, passwordHash);
};
