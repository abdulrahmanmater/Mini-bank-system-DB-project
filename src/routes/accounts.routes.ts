import { Router } from "express";

import { UserRole } from "../constants/status";
import {
  createAccountHandler,
  getAccountHandler,
  listAccountsHandler,
  updateAccountStatusHandler,
} from "../controllers/accounts.controller";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createAccountSchema,
  getAccountSchema,
  listAccountsSchema,
  updateAccountStatusSchema,
} from "../validators/accounts.validator";

const router = Router();

router.post(
  "/",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(createAccountSchema),
  createAccountHandler,
);

router.get(
  "/",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(listAccountsSchema),
  listAccountsHandler,
);

router.get(
  "/:account_id",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(getAccountSchema),
  getAccountHandler,
);

router.patch(
  "/:account_id/status",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(updateAccountStatusSchema),
  updateAccountStatusHandler,
);

export default router;
