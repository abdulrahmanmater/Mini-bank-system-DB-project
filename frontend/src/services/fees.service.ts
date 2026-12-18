import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import type { FeeResponse } from "../types"

export const feesService = {
  list: () => get<FeeResponse>(API_PATHS.fees.list),
}
