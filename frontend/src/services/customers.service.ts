import { get, patch } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  CustomerListResponse,
  CustomerDetails,
  ReviewCustomerBody,
  UpdateCustomerStatusBody,
} from "../types"

export interface ListCustomersParams {
  approval_status?: "PENDING" | "APPROVED" | "REJECTED"
  status?: "ACTIVE" | "SUSPENDED"
  page?: number
  page_size?: number
  sort?: string
  order?: string
}

export const customersService = {
  list: async (params: ListCustomersParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.customers.list}?${query}`
      : API_PATHS.customers.list
    const response = await get<{ status: string; data: CustomerListResponse }>(path)
    return response.data
  },

  get: async (customerId: string) => {
    const response = await get<{ status: string; data: { customer: CustomerDetails } }>(
      API_PATHS.customers.byId(customerId),
    )
    return response.data.customer
  },

  approveReject: (customerId: string, body: ReviewCustomerBody) =>
    patch<{ customer: CustomerDetails }>(
      API_PATHS.customers.approval(customerId),
      body,
    ),

  suspendReactivate: (customerId: string, body: UpdateCustomerStatusBody) =>
    patch<{ customer: CustomerDetails }>(
      API_PATHS.customers.status(customerId),
      body,
    ),
}
