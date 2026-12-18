import { Router } from "express";

import { listFeesHandler } from "../controllers/fees.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listFeesSchema } from "../validators/fees.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.CUSTOMER, UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(listFeesSchema),
  listFeesHandler,
);

export default router;
