import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import type { TransactionLimit } from "../types"

export interface TransactionLimitsResponse {
  limits: TransactionLimit[]
}

export const transactionLimitsService = {
  list: async () => {
    const response = await get<{ status: string; data: TransactionLimitsResponse }>(API_PATHS.transactionLimits.list)
    return response.data
  },
}
