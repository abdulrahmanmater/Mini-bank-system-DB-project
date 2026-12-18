import { useCallback, useEffect, useState } from "react"
import { FileText, Search } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { auditLogsService } from "../../services/audit-logs.service"
import type { AuditEntityType, AuditLogItem } from "../../types"

function entityTypeVariant(entityType: AuditEntityType) {
  switch (entityType) {
    case "USERS":
      return "default"
    case "CUSTOMERS":
      return "secondary"
    case "EMPLOYEES":
      return "info"
    case "BANK_ACCOUNTS":
      return "warning"
    case "TRANSACTIONS":
      return "default"
    case "FEES":
      return "secondary"
    case "TRANSACTION_LIMITS":
      return "secondary"
    default:
      return "secondary"
  }
}

interface AuditLogFilters {
  actor_user_id: string
  action: string
  entity_type: AuditEntityType | ""
  entity_id: string
  from: string
  to: string
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: AuditLogFilters = {
  actor_user_id: "",
  action: "",
  entity_type: "",
  entity_id: "",
  from: "",
  to: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

function renderDetails(value: unknown): React.ReactNode {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">—</span>
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return <span className="text-foreground">{String(value)}</span>
  }

  if (Array.isArray(value)) {
    return (
      <details className="text-sm">
        <summary className="cursor-pointer text-primary hover:underline">Array ({value.length})</summary>
        <pre className="mt-2 text-xs text-muted-foreground overflow-auto max-h-32">
          {JSON.stringify(value, null, 2)}
        </pre>
      </details>
    )
  }

  if (typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>)
    return (
      <details className="text-sm">
        <summary className="cursor-pointer text-primary hover:underline">
          Object ({keys.length} field{keys.length !== 1 ? "s" : ""})
        </summary>
        <pre className="mt-2 text-xs text-muted-foreground overflow-auto max-h-32">
          {JSON.stringify(value, null, 2)}
        </pre>
      </details>
    )
  }

  return <span className="text-muted-foreground">—</span>
}

export function AuditLogs() {
  const [filters, setFilters] = useState<AuditLogFilters>({ ...DEFAULT_FILTERS })
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadAuditLogs = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, unknown> = {
        page: filters.page,
        page_size: filters.page_size,
        order: filters.order,
      }
      if (filters.actor_user_id) {
        params.actor_user_id = filters.actor_user_id
      }
      if (filters.action) {
        params.action = filters.action
      }
      if (filters.entity_type) {
        params.entity_type = filters.entity_type
      }
      if (filters.entity_id) {
        params.entity_id = filters.entity_id
      }
      if (filters.from) {
        params.from = filters.from
      }
      if (filters.to) {
        params.to = filters.to
      }
      const result = await auditLogsService.list(params)
      setAuditLogs(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load audit logs.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadAuditLogs()
  }, [loadAuditLogs])

  const handleFilterChange = (key: keyof AuditLogFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))
  }

  const handleResetFilters = () => {
    setFilters({ ...DEFAULT_FILTERS })
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Search className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading audit logs...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load audit logs">
          {error}
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Audit Logs</h2>
          <p className="text-muted-foreground mt-1">
            Review system audit events.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleResetFilters} disabled={loading}>
            Clear Filters
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="border border-border">
        <CardContent className="p-4">
          <form className="grid gap-3 md:grid-cols-6">
            <div className="flex flex-col gap-1">
              <label htmlFor="actor-user-id" className="text-xs font-medium text-muted-foreground">
                Actor User ID
              </label>
              <input
                id="actor-user-id"
                defaultValue={filters.actor_user_id}
                onChange={(e) =>
                  handleFilterChange("actor_user_id", e.target.value)
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="action" className="text-xs font-medium text-muted-foreground">
                Action
              </label>
              <input
                id="action"
                defaultValue={filters.action}
                onChange={(e) => handleFilterChange("action", e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="entity-type" className="text-xs font-medium text-muted-foreground">
                Entity Type
              </label>
              <select
                id="entity-type"
                defaultValue={filters.entity_type}
                onChange={(e) =>
                  handleFilterChange("entity_type", e.target.value as AuditEntityType | "")
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="USERS">Users</option>
                <option value="CUSTOMERS">Customers</option>
                <option value="EMPLOYEES">Employees</option>
                <option value="BANK_ACCOUNTS">Bank Accounts</option>
                <option value="TRANSACTIONS">Transactions</option>
                <option value="FEES">Fees</option>
                <option value="TRANSACTION_LIMITS">Transaction Limits</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="entity-id" className="text-xs font-medium text-muted-foreground">
                Entity ID
              </label>
              <input
                id="entity-id"
                defaultValue={filters.entity_id}
                onChange={(e) => handleFilterChange("entity_id", e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="from" className="text-xs font-medium text-muted-foreground">
                From
              </label>
              <input
                id="from"
                type="datetime-local"
                defaultValue={filters.from}
                onChange={(e) => handleFilterChange("from", e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="to" className="text-xs font-medium text-muted-foreground">
                To
              </label>
              <input
                id="to"
                type="datetime-local"
                defaultValue={filters.to}
                onChange={(e) => handleFilterChange("to", e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="md:col-span-6 flex items-end">
              <Button type="submit" className="w-full">
                Apply
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* List */}
      <Card>
        <CardHeader
          title="Audit Logs"
          description={
            auditLogs.length === 0
              ? "No audit logs found."
              : `${pagination.total_items} audit log entr${pagination.total_items === 1 ? "y" : "ies"} found.`
          }
        />
        <CardContent>
          {auditLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <FileText className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No audit logs
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no audit logs matching your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Created At
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Actor
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Actor ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Action
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Entity Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Entity ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr
                      key={log.audit_log_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs">
                        <DateDisplay date={log.created_at} />
                      </td>
                      <td className="px-4 py-3">
                        {log.actor_name ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {log.actor_user_id ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {log.action}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={entityTypeVariant(log.entity_type)}>
                          {log.entity_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {log.entity_id ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {renderDetails(log.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {auditLogs.length > 0 && (
          <CardFooter>
            <Pagination
              page={pagination.page}
              page_size={pagination.page_size}
              total_items={pagination.total_items}
              total_pages={pagination.total_pages}
              onPageChange={(nextPage) => {
                setFilters((prev) => ({ ...prev, page: nextPage }))
              }}
            />
          </CardFooter>
        )}
      </Card>
    </div>
  )
}
