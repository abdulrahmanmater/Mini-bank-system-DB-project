import { Router } from "express";

import { UserRole } from "../constants/status";
import {
  createDepositHandler,
  createTransferHandler,
  createWithdrawalHandler,
  getTransactionHandler,
  listTransactionsHandler,
  reverseTransactionHandler,
} from "../controllers/transactions.controller";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createDepositSchema,
  createTransferSchema,
  createWithdrawalSchema,
  getTransactionSchema,
  listTransactionsSchema,
  reverseTransactionSchema,
} from "../validators/transactions.validator";

const router = Router();

router.post(
  "/deposits",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(createDepositSchema),
  createDepositHandler,
);

router.post(
  "/withdrawals",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(createWithdrawalSchema),
  createWithdrawalHandler,
);

router.post(
  "/transfers",
  auth,
  authorize(UserRole.CUSTOMER),
  validate(createTransferSchema),
  createTransferHandler,
);

router.post(
  "/:transaction_id/reversal",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(reverseTransactionSchema),
  reverseTransactionHandler,
);

router.get(
  "/",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(listTransactionsSchema),
  listTransactionsHandler,
);

router.get(
  "/:transaction_id",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(getTransactionSchema),
  getTransactionHandler,
);

export default router;
