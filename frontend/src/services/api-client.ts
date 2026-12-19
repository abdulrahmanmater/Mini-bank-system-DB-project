import type { ApiErrorBody } from "../types"

export class ApiError extends Error {
  public readonly status: number
  public readonly errors: ApiErrorBody["errors"] | undefined

  constructor(status: number, message: string, errors?: ApiErrorBody["errors"]) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.errors = errors
  }
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api"

let onUnauthorized: (() => void) | null = null

/**
 * Registers a handler invoked whenever a protected request receives a 401.
 * The AuthProvider uses this to clear invalid/expired sessions.
 */
export const setUnauthorizedHandler = (handler: () => void): void => {
  onUnauthorized = handler
}

async function parseJson<T>(response: Response): Promise<T | undefined> {
  const contentType = response.headers.get("content-type") ?? ""
  if (!contentType.includes("application/json")) return undefined
  return (await response.json()) as T
}

function buildHeaders(
  init: RequestInit,
  token: string | null,
): HeadersInit {
  const headers: Record<string, string> = {}
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const hasBody =
    init.body != null &&
    !(init.body instanceof FormData) &&
    !(init.body instanceof URLSearchParams) &&
    !(init.body instanceof Blob)

  if (hasBody && (typeof init.body === "string" || typeof init.body === "object")) {
    headers["Content-Type"] = "application/json"
  }

  // Merge user-supplied headers last so they can override defaults.
  if (init.headers) {
    const initHeaders = new Headers(init.headers)
    for (const [key, value] of initHeaders.entries()) {
      headers[key] = value
    }
  }

  return headers
}

export async function client<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = sessionStorage.getItem("bank_access_token")

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: buildHeaders(init, token),
  })

  if (response.status === 401) {
    if (onUnauthorized) {
      onUnauthorized()
    }
    throw new ApiError(
      401,
      "Session expired or invalid. Please log in again.",
    )
  }

  if (!response.ok) {
    const body: ApiErrorBody =
      (await parseJson<ApiErrorBody>(response)) ?? ({} as ApiErrorBody)
    const message = body.message || `Request failed with status ${response.status}`
    throw new ApiError(response.status, message, body.errors)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await parseJson<T>(response)) as T
}

export const get = <T>(path: string, init?: RequestInit) =>
  client<T>(path, { ...init, method: "GET" })

export const post = <T>(path: string, body?: unknown, init?: RequestInit) =>
  client<T>(path, {
    ...init,
    method: "POST",
    body: body != null ? JSON.stringify(body) : undefined,
  })

export const del = <T>(path: string, init?: RequestInit) =>
  client<T>(path, { ...init, method: "DELETE" })

export const patch = <T>(path: string, body?: unknown, init?: RequestInit) =>
  client<T>(path, {
    ...init,
    method: "PATCH",
    body: body != null ? JSON.stringify(body) : undefined,
  })
