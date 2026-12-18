import { Router } from "express";

import {
  listJournalEntriesHandler,
  getJournalEntryHandler,
} from "../controllers/journal-entries.controller";
import { UserRole } from "../constants/status";
import { auth } from "../middlewares/auth.middleware";
import { authorize } from "../middlewares/authorize.middleware";
import { validate } from "../middlewares/validate.middleware";
import {
  listJournalEntriesSchema,
  getJournalEntrySchema,
} from "../validators/journal-entries.validator";

const router = Router();

router.get(
  "/",
  auth,
  authorize(UserRole.ADMIN),
  validate(listJournalEntriesSchema),
  listJournalEntriesHandler,
);

router.get(
  "/:journal_entry_id",
  auth,
  authorize(UserRole.ADMIN),
  validate(getJournalEntrySchema),
  getJournalEntryHandler,
);

export default router;
