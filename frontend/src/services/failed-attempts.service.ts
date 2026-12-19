import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  FailedAttemptListResponse,
  ListFailedAttemptsQuery,
} from "../types"

export const failedAttemptsService = {
  list: async (params: ListFailedAttemptsQuery = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.failedAttempts.list}?${query}`
      : API_PATHS.failedAttempts.list
    const response = await get<{ status: string; data: FailedAttemptListResponse }>(path)
    return response.data
  },
}
