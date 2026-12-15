import { Router } from "express";

import {
  getMeHandler,
  loginHandler,
  logoutHandler,
  registerCustomerHandler,
} from "../controllers/auth.controller";
import { auth } from "../middlewares/auth.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  loginSchema,
  registerCustomerSchema,
} from "../validators/auth.validator";

const router = Router();

router.post("/login", validate(loginSchema), loginHandler);
router.post("/logout", logoutHandler);
router.post("/register/customer", validate(registerCustomerSchema), registerCustomerHandler);
router.get("/me", auth, getMeHandler);

export default router;
