import { Router } from "express";

import auditLogsRoutes from "./audit-logs.routes";
import accountTypesRoutes from "./account-types.routes";
import authRoutes from "./auth.routes";
import accountsRoutes from "./accounts.routes";
import beneficiariesRoutes from "./beneficiaries.routes";
import customersRoutes from "./customers.routes";
import employeesRoutes from "./employees.routes";
import failedAttemptsRoutes from "./failed-attempts.routes";
import feesRoutes from "./fees.routes";
import journalEntriesRoutes from "./journal-entries.routes";
import reportsRoutes from "./reports.routes";
import statementsRoutes from "./statements.routes";
import transactionLimitsRoutes from "./transaction-limits.routes";
import transactionsRoutes from "./transactions.routes";

const router = Router();

router.use("/account-types", accountTypesRoutes);
router.use("/auth", authRoutes);
router.use("/accounts", accountsRoutes);
router.use("/accounts", statementsRoutes);
router.use("/audit-logs", auditLogsRoutes);
router.use("/fees", feesRoutes);
router.use("/journal-entries", journalEntriesRoutes);
router.use("/reports", reportsRoutes);
router.use("/beneficiaries", beneficiariesRoutes);
router.use("/customers", customersRoutes);
router.use("/employees", employeesRoutes);
router.use("/failed-attempts", failedAttemptsRoutes);
router.use("/transaction-limits", transactionLimitsRoutes);
router.use("/transactions", transactionsRoutes);

export default router;
