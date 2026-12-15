import { randomInt } from "crypto";

import { AccountStatus, UserRole } from "../constants/status";
import { ForbiddenError } from "../errors/forbidden-error";
import { NotFoundError } from "../errors/not-found-error";
import {
  createBankAccount,
  findBankAccountById,
  listBankAccounts,
  updateBankAccountStatus,
  type AccountListItem,
  type CreatedAccountRecord,
} from "../repositories/accounts.repository";
import type { ListAccountsQuery } from "../validators/accounts.validator";

const ACCOUNT_NUMBER_LENGTH = 16;

const generateAccountNumber = (): string => {
  const firstDigit = randomInt(1, 10).toString();
  let remainingDigits = "";

  for (let i = 1; i < ACCOUNT_NUMBER_LENGTH; i += 1) {
    remainingDigits += randomInt(0, 10).toString();
  }

  return `${firstDigit}${remainingDigits}`;
};

export interface AccountPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface AccountListResult {
  items: AccountListItem[];
  pagination: AccountPagination;
}

export interface AccountRequester {
  id: string;
  role: UserRole;
}

export interface OpenAccountInput {
  customerId: string;
  accountTypeId: string;
  employeeUserId: string;
}

export const openAccount = async (
  input: OpenAccountInput,
): Promise<CreatedAccountRecord> => {
  return createBankAccount({
    customerId: input.customerId,
    accountTypeId: input.accountTypeId,
    employeeUserId: input.employeeUserId,
    generateAccountNumber,
  });
};

export const listAccounts = async (
  query: ListAccountsQuery,
  requester: AccountRequester,
): Promise<AccountListResult> => {
  let customerIdFilter: string | null = query.customer_id ?? null;

  if (requester.role === UserRole.CUSTOMER) {
    if (customerIdFilter && customerIdFilter !== requester.id) {
      throw new ForbiddenError("You can only view your own bank accounts");
    }

    customerIdFilter = requester.id;
  }

  const { items, totalItems } = await listBankAccounts({
    customerId: customerIdFilter,
    status: query.status ?? null,
    limit: query.page_size,
    offset: (query.page - 1) * query.page_size,
    order: query.order,
  });

  return {
    items,
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total_items: totalItems,
      total_pages:
        totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
    },
  };
};

export const getAccountById = async (
  accountId: string,
  requester: AccountRequester,
): Promise<AccountListItem> => {
  const account = await findBankAccountById(accountId);

  if (!account) {
    throw new NotFoundError("Bank account not found");
  }

  if (
    requester.role === UserRole.CUSTOMER &&
    account.customer_id !== requester.id
  ) {
    throw new ForbiddenError("You can only view your own bank accounts");
  }

  return account;
};

export interface UpdateAccountStatusInput {
  accountId: string;
  status: AccountStatus;
  employeeUserId: string;
}

export const updateAccountStatus = async (
  input: UpdateAccountStatusInput,
): Promise<AccountListItem> => {
  return updateBankAccountStatus(input);
};
