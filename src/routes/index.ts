import { Router } from "express";

import authRoutes from "./auth.routes";
import accountsRoutes from "./accounts.routes";
import beneficiariesRoutes from "./beneficiaries.routes";
import customersRoutes from "./customers.routes";
import employeesRoutes from "./employees.routes";
import transactionsRoutes from "./transactions.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/accounts", accountsRoutes);
router.use("/beneficiaries", beneficiariesRoutes);
router.use("/customers", customersRoutes);
router.use("/employees", employeesRoutes);
router.use("/transactions", transactionsRoutes);

export default router;
