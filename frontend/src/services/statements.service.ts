import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type { StatementResponse } from "../types"

export interface StatementParams {
  from?: string
  to?: string
  transaction_type?: string
  status?: string
  page?: number
  page_size?: number
  order?: string
}

export const statementsService = {
  get: async (accountId: string, params: StatementParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.accounts.statement(accountId)}?${query}`
      : API_PATHS.accounts.statement(accountId)
    const response = await get<{ status: string; data: StatementResponse }>(path)
    return response.data
  },
}
