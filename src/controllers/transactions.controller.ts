import type { Request, Response } from "express";

import {
  assertValidIdempotencyKey,
  createDeposit,
  createTransfer,
  createWithdrawal,
} from "../services/transactions.service";
import type {
  CreateDepositBody,
  CreateTransferBody,
  CreateWithdrawalBody,
} from "../validators/transactions.validator";

export const createDepositHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { body } = req.validated as { body: CreateDepositBody };
  const idempotencyKey = assertValidIdempotencyKey(
    req.headers["idempotency-key"],
  );

  const { transaction, replayed } = await createDeposit({
    destinationAccountId: body.destination_account_id,
    amount: body.amount,
    description: body.description,
    idempotencyKey,
    employeeUserId: req.user!.id,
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

  const { transaction, replayed } = await createWithdrawal({
    sourceAccountId: body.source_account_id,
    amount: body.amount,
    description: body.description,
    idempotencyKey,
    employeeUserId: req.user!.id,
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

  const { transaction, replayed } = await createTransfer({
    sourceAccountId: body.source_account_id,
    destinationAccountId: body.destination_account_id,
    amount: body.amount,
    amountMode: body.amount_mode,
    description: body.description,
    idempotencyKey,
    customerUserId: req.user!.id,
  });

  res.status(replayed ? 200 : 201).json({
    status: "success",
    data: {
      transaction,
    },
  });
};
