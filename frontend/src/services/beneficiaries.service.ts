import { get, post, patch, del } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  BeneficiaryListResponse,
  BeneficiaryResponse,
  CreateBeneficiaryRequest,
  UpdateBeneficiaryRequest,
} from "../types"

export interface ListBeneficiariesParams {
  page?: number
  page_size?: number
  sort?: string
  order?: string
}

export const beneficiariesService = {
  list: async (params: ListBeneficiariesParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.beneficiaries.list}?${query}`
      : API_PATHS.beneficiaries.list
    const response = await get<{ status: string; data: BeneficiaryListResponse }>(path)
    return response.data
  },

  get: async (beneficiaryId: string) => {
    const response = await get<{ status: string; data: BeneficiaryResponse }>(
      API_PATHS.beneficiaries.byId(beneficiaryId),
    )
    return response.data
  },

  create: (body: CreateBeneficiaryRequest) =>
    post<BeneficiaryResponse>(API_PATHS.beneficiaries.list, body),

  update: (beneficiaryId: string, body: UpdateBeneficiaryRequest) =>
    patch<BeneficiaryResponse>(
      API_PATHS.beneficiaries.byId(beneficiaryId),
      body,
    ),

  delete: (beneficiaryId: string) =>
    del<{ message: string }>(API_PATHS.beneficiaries.byId(beneficiaryId)),
}
