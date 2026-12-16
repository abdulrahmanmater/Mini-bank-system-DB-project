import { Router } from "express";

import { UserRole } from "../constants/status";
import { getStatementHandler } from "../controllers/statements.controller";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { statementSchema } from "../validators/statements.validator";

const router = Router();

router.get(
  "/:account_id/statement",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(statementSchema),
  getStatementHandler,
);

export default router;
