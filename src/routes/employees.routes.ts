import { Router } from "express";

import {
  createEmployeeHandler,
  getEmployeeHandler,
  listEmployeesHandler,
  updateEmployeeHandler,
  updateEmployeeStatusHandler,
} from "../controllers/employees.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createEmployeeSchema,
  getEmployeeSchema,
  listEmployeesSchema,
  updateEmployeeSchema,
  updateEmployeeStatusSchema,
} from "../validators/employees.validator";

const router = Router();

router.post(
  "/",
  auth,
  authorize(UserRole.ADMIN),
  validate(createEmployeeSchema),
  createEmployeeHandler,
);

router.get(
  "/",
  auth,
  authorize(UserRole.ADMIN),
  validate(listEmployeesSchema),
  listEmployeesHandler,
);

router.get(
  "/:employee_id",
  auth,
  authorize(UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(getEmployeeSchema),
  getEmployeeHandler,
);

router.patch(
  "/:employee_id/status",
  auth,
  authorize(UserRole.ADMIN),
  validate(updateEmployeeStatusSchema),
  updateEmployeeStatusHandler,
);

router.patch(
  "/:employee_id",
  auth,
  authorize(UserRole.EMPLOYEE, UserRole.ADMIN),
  validate(updateEmployeeSchema),
  updateEmployeeHandler,
);

export default router;
