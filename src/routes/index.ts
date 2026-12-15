import { Router } from "express";

import authRoutes from "./auth.routes";
import accountsRoutes from "./accounts.routes";
import customersRoutes from "./customers.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/accounts", accountsRoutes);
router.use("/customers", customersRoutes);

export default router;
