import { get, post, patch } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  CreateEmployeeRequest,
  CreateEmployeeResponse,
  EmployeeListItem,
  EmployeeListResponse,
  UpdateEmployeeRequest,
  UpdateEmployeeResponse,
  UpdateEmployeeStatusRequest,
  UpdateEmployeeStatusResponse,
} from "../types"

export interface ListEmployeesParams {
  role?: "EMPLOYEE" | "ADMIN"
  status?: "ACTIVE" | "SUSPENDED"
  page?: number
  page_size?: number
  sort?: string
  order?: string
}

export const employeesService = {
  list: async (params: ListEmployeesParams = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.employees.list}?${query}`
      : API_PATHS.employees.list
    const response = await get<{ status: string; data: EmployeeListResponse }>(path)
    return response.data
  },

  get: async (employeeId: string) => {
    const response = await get<{ status: string; data: { employee: EmployeeListItem } }>(
      API_PATHS.employees.byId(employeeId),
    )
    return response.data.employee
  },

  create: (body: CreateEmployeeRequest) =>
    post<CreateEmployeeResponse>(API_PATHS.employees.create, body),

  update: (employeeId: string, body: UpdateEmployeeRequest) =>
    patch<UpdateEmployeeResponse>(
      API_PATHS.employees.byId(employeeId),
      body,
    ),

  updateStatus: (employeeId: string, body: UpdateEmployeeStatusRequest) =>
    patch<UpdateEmployeeStatusResponse>(
      API_PATHS.employees.statusChange(employeeId),
      body,
    ),
}
