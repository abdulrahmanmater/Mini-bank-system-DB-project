import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  JournalEntryDetailResponse,
  JournalEntryListResponse,
  ListJournalEntriesQuery,
} from "../types"

export const journalEntriesService = {
  list: (params: ListJournalEntriesQuery = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.journalEntries.list}?${query}`
      : API_PATHS.journalEntries.list
    return get<JournalEntryListResponse>(path)
  },

  get: (journalEntryId: string) =>
    get<JournalEntryDetailResponse>(
      API_PATHS.journalEntries.byId(journalEntryId),
    ),
}
