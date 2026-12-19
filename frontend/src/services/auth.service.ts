import { get, post } from "./api-client"
import { API_PATHS } from "./endpoints"
import type {
  LoginRequest,
  LoginResponse,
  RegisterCustomerRequest,
  RegisterCustomerResponse,
  User,
} from "../types"

export const authService = {
  login: (data: LoginRequest) => post<LoginResponse>(API_PATHS.auth.login, data),

  registerCustomer: (data: RegisterCustomerRequest) =>
    post<RegisterCustomerResponse>(API_PATHS.auth.registerCustomer, data),

  me: async () => {
    const response = await get<{ status: string; data: { user: User } }>(API_PATHS.auth.me)
    return response.data
  },

  logout: () => post<{ message: string }>(API_PATHS.auth.logout),
}
