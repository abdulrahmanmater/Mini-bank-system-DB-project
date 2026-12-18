import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import type { AccountType } from "../types"

export interface AccountTypesResponse {
  account_types: AccountType[]
}

export const accountTypesService = {
  list: () => get<AccountTypesResponse>(API_PATHS.accountTypes.list),
}
