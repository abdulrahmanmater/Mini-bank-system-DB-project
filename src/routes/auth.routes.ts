import { Router } from "express";

import { registerCustomerHandler } from "../controllers/auth.controller";
import { validate } from "../middlewares/validate.middleware";
import { registerCustomerSchema } from "../validators/auth.validator";

const router = Router();

router.post("/register/customer", validate(registerCustomerSchema), registerCustomerHandler);

export default router;
