import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  JournalEntryDetailResponse,
  JournalEntryListResponse,
  ListJournalEntriesQuery,
} from "../types"

export const journalEntriesService = {
  list: async (params: ListJournalEntriesQuery = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.journalEntries.list}?${query}`
      : API_PATHS.journalEntries.list
    const response = await get<{ status: string; data: JournalEntryListResponse }>(path)
    return response.data
  },

  get: async (journalEntryId: string) => {
    const response = await get<{ status: string; data: JournalEntryDetailResponse }>(
      API_PATHS.journalEntries.byId(journalEntryId),
    )
    return response.data
  },
}
