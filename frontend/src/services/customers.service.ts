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
  list: (params: ListCustomersParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.customers.list}?${query}`
      : API_PATHS.customers.list
    return get<CustomerListResponse>(path)
  },

  get: (customerId: string) =>
    get<{ customer: CustomerDetails }>(
      API_PATHS.customers.byId(customerId),
    ),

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
