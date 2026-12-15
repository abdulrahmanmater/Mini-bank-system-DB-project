import { Router } from "express";

import { UserRole } from "../constants/status";
import {
  createBeneficiaryHandler,
  deleteBeneficiaryHandler,
  getBeneficiaryHandler,
  listBeneficiariesHandler,
  updateBeneficiaryHandler,
} from "../controllers/beneficiaries.controller";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  createBeneficiarySchema,
  deleteBeneficiarySchema,
  getBeneficiarySchema,
  listBeneficiariesSchema,
  updateBeneficiarySchema,
} from "../validators/beneficiaries.validator";

const router = Router();

router.post(
  "/",
  auth,
  authorize(UserRole.CUSTOMER),
  validate(createBeneficiarySchema),
  createBeneficiaryHandler,
);

router.get(
  "/",
  auth,
  authorize(UserRole.CUSTOMER),
  validate(listBeneficiariesSchema),
  listBeneficiariesHandler,
);

router.get(
  "/:beneficiary_id",
  auth,
  authorize(UserRole.CUSTOMER),
  validate(getBeneficiarySchema),
  getBeneficiaryHandler,
);

router.patch(
  "/:beneficiary_id",
  auth,
  authorize(UserRole.CUSTOMER),
  validate(updateBeneficiarySchema),
  updateBeneficiaryHandler,
);

router.delete(
  "/:beneficiary_id",
  auth,
  authorize(UserRole.CUSTOMER),
  validate(deleteBeneficiarySchema),
  deleteBeneficiaryHandler,
);

export default router;