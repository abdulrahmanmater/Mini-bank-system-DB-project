import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import type { FeeResponse } from "../types"

export const feesService = {
  list: async () => {
    const response = await get<{ status: string; data: FeeResponse }>(API_PATHS.fees.list)
    return response.data
  },
}
