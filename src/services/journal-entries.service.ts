import {
  listJournalEntries as listJournalEntriesInRepository,
  type JournalEntryItem,
} from "../repositories/journal-entries.repository";
import {
  getJournalEntry as getJournalEntryInRepository,
  type JournalEntryDetail,
  type JournalEntryLineItem,
} from "../repositories/journal-entries.repository";
import type { ListJournalEntriesQuery } from "../validators/journal-entries.validator";

export interface JournalEntryPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface JournalEntryListResult {
  items: JournalEntryItem[];
  pagination: JournalEntryPagination;
}

export interface JournalEntryDetailResult {
  journal_entry: JournalEntryDetail | null;
  lines: JournalEntryLineItem[];
}

export const listJournalEntries = async (
  query: ListJournalEntriesQuery,
): Promise<JournalEntryListResult> => {
  const { items, totalItems } = await listJournalEntriesInRepository({
    transactionId: query.transaction_id ?? null,
    transactionType: query.transaction_type ?? null,
    from: query.from ?? null,
    to: query.to ?? null,
    limit: query.page_size,
    offset: (query.page - 1) * query.page_size,
    order: query.order,
  });

  return {
    items,
    pagination: {
      page: query.page,
      page_size: query.page_size,
      total_items: totalItems,
      total_pages:
        totalItems === 0 ? 0 : Math.ceil(totalItems / query.page_size),
    },
  };
};

export const getJournalEntry = async (
  journalEntryId: string,
): Promise<JournalEntryDetailResult> => {
  return getJournalEntryInRepository(journalEntryId);
};

export type ListJournalEntriesItem = JournalEntryItem;
export type ListJournalEntriesLine = JournalEntryLineItem;
export type JournalEntryDetailHeader = JournalEntryDetail;
