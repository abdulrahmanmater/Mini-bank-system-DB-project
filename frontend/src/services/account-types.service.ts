import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import type { AccountType } from "../types"

export interface AccountTypesResponse {
  account_types: AccountType[]
}

export const accountTypesService = {
  list: async () => {
    const response = await get<{ status: string; data: AccountTypesResponse }>(API_PATHS.accountTypes.list)
    return response.data
  },
}
