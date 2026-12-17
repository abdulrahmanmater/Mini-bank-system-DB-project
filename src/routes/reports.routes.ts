import { Router } from "express";

import { listEmployeeActivityHandler } from "../controllers/reports.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listEmployeeActivitySchema } from "../validators/reports.validator";

const router = Router();

router.get(
  "/employee-activity",
  auth,
  authorize(UserRole.ADMIN),
  validate(listEmployeeActivitySchema),
  listEmployeeActivityHandler,
);

export default router;
