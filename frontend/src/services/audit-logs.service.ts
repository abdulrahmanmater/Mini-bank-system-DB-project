import { get } from "./api-client"
import { API_PATHS } from "./endpoints"
import { buildQueryString } from "./query"
import type {
  AuditLogListResponse,
  ListAuditLogsQuery,
} from "../types"

export const auditLogsService = {
  list: (params: ListAuditLogsQuery = {}) => {
    const query = buildQueryString(params as Record<string, unknown>)
    const path = query
      ? `${API_PATHS.auditLogs.list}?${query}`
      : API_PATHS.auditLogs.list
    return get<AuditLogListResponse>(path)
  },
}
