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
  list: (params: ListBeneficiariesParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.beneficiaries.list}?${query}`
      : API_PATHS.beneficiaries.list
    return get<BeneficiaryListResponse>(path)
  },

  get: (beneficiaryId: string) =>
    get<BeneficiaryResponse>(API_PATHS.beneficiaries.byId(beneficiaryId)),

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
