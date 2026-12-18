import { get, post } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  TransferRequest,
  TransferResponse,
  TransactionListResponse,
  TransactionDetails,
} from "../types"

export interface ListTransactionsParams {
  account_id?: string
  transaction_type?: string
  status?: string
  from?: string
  to?: string
  page?: number
  page_size?: number
  sort?: string
  order?: string
}

export const transactionsService = {
  list: (params: ListTransactionsParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.transactions.list}?${query}`
      : API_PATHS.transactions.list
    return get<TransactionListResponse>(path)
  },

  get: (transactionId: string) =>
    get<{ transaction: TransactionDetails }>(
      API_PATHS.transactions.byId(transactionId),
    ),

  transfer: (body: TransferRequest, idempotencyKey: string) =>
    post<TransferResponse>(API_PATHS.transactions.transfer, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),
}
