import { Router } from "express";

import {
  getCustomerHandler,
  listCustomersHandler,
  reviewCustomerHandler,
  updateCustomerStatusHandler,
} from "../controllers/customers.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  getCustomerSchema,
  listCustomersSchema,
  reviewCustomerSchema,
  updateCustomerStatusSchema,
} from "../validators/customers.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(listCustomersSchema),
  listCustomersHandler,
);

router.get(
  "/:customer_id",
  auth,
  authorize(UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(getCustomerSchema),
  getCustomerHandler,
);

router.patch(
  "/:customer_id/approval",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(reviewCustomerSchema),
  reviewCustomerHandler,
);

router.patch(
  "/:customer_id/status",
  auth,
  authorize(UserRole.EMPLOYEE),
  validate(updateCustomerStatusSchema),
  updateCustomerStatusHandler,
);

export default router;
