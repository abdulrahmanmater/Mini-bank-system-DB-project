import { Router } from "express";

import { listAccountTypesHandler } from "../controllers/account-types.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listAccountTypesSchema } from "../validators/account-types.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(listAccountTypesSchema),
  listAccountTypesHandler,
);

export default router;
