import type { Request, Response } from "express";

import {
  getAccountById,
  listAccounts,
  openAccount,
  updateAccountStatus,
} from "../services/accounts.service";
import type {
  CreateAccountBody,
  GetAccountParams,
  ListAccountsQuery,
  UpdateAccountStatusBody,
  UpdateAccountStatusParams,
} from "../validators/accounts.validator";

export const createAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateAccountBody };

  const account = await openAccount({
    customerId: body.customer_id,
    accountTypeId: body.account_type_id,
    employeeUserId: req.user!.id,
  });

  res.status(201).json({
    status: "success",
    data: {
      account,
    },
  });
};

export const listAccountsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListAccountsQuery };

  const result = await listAccounts(query, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getAccountHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: GetAccountParams };

  const account = await getAccountById(params.account_id, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: {
      account,
    },
  });
};

export const updateAccountStatusHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params, body } = req.validated as {
    params: UpdateAccountStatusParams;
    body: UpdateAccountStatusBody;
  };

  const account = await updateAccountStatus({
    accountId: params.account_id,
    status: body.status,
    employeeUserId: req.user!.id,
  });

  res.status(200).json({
    status: "success",
    data: {
      account,
    },
  });
};
