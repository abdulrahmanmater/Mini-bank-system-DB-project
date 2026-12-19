import { get, post } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  TransferRequest,
  TransferResponse,
  TransactionListResponse,
  TransactionDetails,
  DepositBody,
  WithdrawalBody,
  ReversalBody,
  FinancialTransactionResult,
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
  list: async (params: ListTransactionsParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.transactions.list}?${query}`
      : API_PATHS.transactions.list
    const response = await get<{ status: string; data: TransactionListResponse }>(path)
    return response.data
  },

  get: async (transactionId: string) => {
    const response = await get<{ status: string; data: { transaction: TransactionDetails } }>(
      API_PATHS.transactions.byId(transactionId),
    )
    return response.data.transaction
  },

  transfer: (body: TransferRequest, idempotencyKey: string) =>
    post<TransferResponse>(API_PATHS.transactions.transfer, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),

  deposit: (body: DepositBody, idempotencyKey: string) =>
    post<FinancialTransactionResult>(API_PATHS.transactions.deposit, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),

  withdrawal: (body: WithdrawalBody, idempotencyKey: string) =>
    post<FinancialTransactionResult>(API_PATHS.transactions.withdrawal, body, {
      headers: { "Idempotency-Key": idempotencyKey },
    }),

  reverse: (transactionId: string, body: ReversalBody, idempotencyKey: string) =>
    post<FinancialTransactionResult>(
      API_PATHS.transactions.reversal(transactionId),
      body,
      { headers: { "Idempotency-Key": idempotencyKey } },
    ),
}
