import { Router } from "express";

import { listAuditLogsHandler } from "../controllers/audit-logs.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listAuditLogsSchema } from "../validators/audit-logs.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.ADMIN),
  validate(listAuditLogsSchema),
  listAuditLogsHandler,
);

export default router;
