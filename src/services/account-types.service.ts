import { listAccountTypes as listAccountTypesRepository } from "../repositories/account-types.repository";
import type { AccountType } from "../repositories/account-types.repository";

export interface AccountTypeListResult {
  account_types: AccountType[];
}

export const listAccountTypes = async (): Promise<AccountTypeListResult> => {
  const account_types = await listAccountTypesRepository();

  return { account_types };
};
