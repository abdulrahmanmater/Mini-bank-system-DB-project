import { Router } from "express";

import { listTransactionLimitsHandler } from "../controllers/transaction-limits.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listTransactionLimitsSchema } from "../validators/transaction-limits.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(listTransactionLimitsSchema),
  listTransactionLimitsHandler,
);

export default router;
