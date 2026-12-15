import { Router } from "express";

import authRoutes from "./auth.routes";
import customersRoutes from "./customers.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/customers", customersRoutes);

export default router;
