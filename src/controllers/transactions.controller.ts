import type { Request, Response } from "express";

import {
  assertValidIdempotencyKey,
  createDeposit,
  createReversal,
  createTransfer,
  createWithdrawal,
  getTransactionById,
  listTransactions,
} from "../services/transactions.service";
import type {
  CreateDepositBody,
  CreateTransferBody,
  CreateWithdrawalBody,
  GetTransactionParams,
  ListTransactionsQuery,
  ReverseTransactionBody,
  ReverseTransactionParams,
} from "../validators/transactions.validator";
import { getRequestIp } from "../utils/request-ip";

export const createDepositHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateDepositBody };
  const idempotencyKey = assertValidIdempotencyKey(
    req.headers["idempotency-key"],
  );
  const ipAddress = getRequestIp(req);

  const { transaction, replayed } = await createDeposit({
    destinationAccountId: body.destination_account_id,
    amount: body.amount,
    description: body.description,
    idempotencyKey,
    employeeUserId: req.user!.id,
    ipAddress,
  });

  res.status(replayed ? 200 : 201).json({
    status: "success",
    data: {
      transaction,
    },
  });
};

export const createWithdrawalHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateWithdrawalBody };
  const idempotencyKey = assertValidIdempotencyKey(
    req.headers["idempotency-key"],
  );
  const ipAddress = getRequestIp(req);

  const { transaction, replayed } = await createWithdrawal({
    sourceAccountId: body.source_account_id,
    amount: body.amount,
    description: body.description,
    idempotencyKey,
    employeeUserId: req.user!.id,
    ipAddress,
  });

  res.status(replayed ? 200 : 201).json({
    status: "success",
    data: {
      transaction,
    },
  });
};

export const createTransferHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateTransferBody };
  const idempotencyKey = assertValidIdempotencyKey(
    req.headers["idempotency-key"],
  );
  const ipAddress = getRequestIp(req);

  const { transaction, replayed } = await createTransfer({
    sourceAccountId: body.source_account_id,
    destinationAccountId: body.destination_account_id,
    amount: body.amount,
    amountMode: body.amount_mode,
    description: body.description,
    idempotencyKey,
    customerUserId: req.user!.id,
    ipAddress,
  });

  res.status(replayed ? 200 : 201).json({
    status: "success",
    data: {
      transaction,
    },
  });
};

export const reverseTransactionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body, params } = req.validated as {
    body: ReverseTransactionBody;
    params: ReverseTransactionParams;
  };
  const idempotencyKey = assertValidIdempotencyKey(
    req.headers["idempotency-key"],
  );
  const ipAddress = getRequestIp(req);

  const { transaction, replayed } = await createReversal({
    originalTransactionId: params.transaction_id,
    reason: body.reason,
    idempotencyKey,
    employeeUserId: req.user!.id,
    ipAddress,
  });

  res.status(replayed ? 200 : 201).json({
    status: "success",
    data: {
      transaction,
    },
  });
};

export const listTransactionsHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListTransactionsQuery };

  const result = await listTransactions(query, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getTransactionHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: GetTransactionParams };

  const transaction = await getTransactionById(params.transaction_id, {
    id: req.user!.id,
    role: req.user!.role,
  });

  res.status(200).json({
    status: "success",
    data: {
      transaction,
    },
  });
};
