import { Router } from "express";

import { listFailedAttemptsHandler } from "../controllers/failed-attempts.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import { listFailedAttemptsSchema } from "../validators/failed-attempts.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.ADMIN),
  validate(listFailedAttemptsSchema),
  listFailedAttemptsHandler,
);

export default router;
