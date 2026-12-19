import { get, post, patch } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  Account,
  AccountListResponse,
  OpenAccountBody,
  OpenAccountResponse,
  UpdateAccountStatusBody,
} from "../types"

export interface ListAccountsParams {
  customer_id?: string
  status?: string
  page?: number
  page_size?: number
  sort?: string
  order?: string
}

export const accountsService = {
  list: async (params: ListAccountsParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query ? `${API_PATHS.accounts.list}?${query}` : API_PATHS.accounts.list
    const response = await get<{ status: string; data: AccountListResponse }>(path)
    return response.data
  },

  get: async (accountId: string) => {
    const response = await get<{ status: string; data: { account: Account } }>(
      API_PATHS.accounts.byId(accountId),
    )
    return response.data.account
  },

  open: (body: OpenAccountBody) =>
    post<OpenAccountResponse>(API_PATHS.accounts.open, body),

  updateStatus: (accountId: string, body: UpdateAccountStatusBody) =>
    patch<{ account: Account }>(
      API_PATHS.accounts.statusChange(accountId),
      body,
    ),
}
