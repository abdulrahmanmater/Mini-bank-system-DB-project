import type { Request, Response } from "express";

import { listJournalEntries } from "../services/journal-entries.service";
import { getJournalEntry as getJournalEntryService } from "../services/journal-entries.service";
import type {
  ListJournalEntriesQuery,
  GetJournalEntryParams,
} from "../validators/journal-entries.validator";
import { NotFoundError } from "../errors/not-found-error";

export const listJournalEntriesHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { query } = req.validated as { query: ListJournalEntriesQuery };

  const result = await listJournalEntries(query);

  res.status(200).json({
    status: "success",
    data: result,
  });
};

export const getJournalEntryHandler = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { params } = req.validated as { params: GetJournalEntryParams };

  const result = await getJournalEntryService(params.journal_entry_id);

  if (!result.journal_entry) {
    throw new NotFoundError("Journal entry not found");
  }

  res.status(200).json({
    status: "success",
    data: result,
  });
};
