import { useCallback, useEffect, useState } from "react"
import { ShieldAlert } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { failedAttemptsService } from "../../services/failed-attempts.service"
import type { FailedAttemptItem, FailedAttemptType } from "../../types"

function attemptTypeVariant(type: FailedAttemptType) {
  switch (type) {
    case "LOGIN":
      return "default"
    case "FINANCIAL_TRANSACTION":
      return "warning"
    default:
      return "secondary"
  }
}

interface FailedAttemptFilters {
  attempt_type: FailedAttemptType | ""
  user_id: string
  transaction_type: string
  account_id: string
  from: string
  to: string
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: FailedAttemptFilters = {
  attempt_type: "",
  user_id: "",
  transaction_type: "",
  account_id: "",
  from: "",
  to: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

export function FailedAttempts() {
  const [filters, setFilters] = useState<FailedAttemptFilters>({ ...DEFAULT_FILTERS })
  const [attempts, setAttempts] = useState<FailedAttemptItem[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadFailedAttempts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, unknown> = {
        page: filters.page,
        page_size: filters.page_size,
        order: filters.order,
      }
      if (filters.attempt_type) {
        params.attempt_type = filters.attempt_type
      }
      if (filters.user_id) {
        params.user_id = filters.user_id
      }
      if (filters.transaction_type) {
        params.transaction_type = filters.transaction_type
      }
      if (filters.account_id) {
        params.account_id = filters.account_id
      }
      if (filters.from) {
        params.from = filters.from
      }
      if (filters.to) {
        params.to = filters.to
      }
      const result = await failedAttemptsService.list(params)
      setAttempts(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load failed attempts.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadFailedAttempts()
  }, [loadFailedAttempts])

  const handleFilterChange = (key: keyof FailedAttemptFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))
  }

  const handleResetFilters = () => {
    setFilters({ ...DEFAULT_FILTERS })
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <ShieldAlert className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading failed attempts...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load failed attempts">
          {error}
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Failed Attempts</h2>
          <p className="text-muted-foreground mt-1">
            Review failed login and financial transaction attempts.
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
          <form className="grid gap-3 md:grid-cols-5">
            <div className="flex flex-col gap-1">
              <label htmlFor="attempt-type" className="text-xs font-medium text-muted-foreground">
                Attempt Type
              </label>
              <select
                id="attempt-type"
                defaultValue={filters.attempt_type}
                onChange={(e) =>
                  handleFilterChange("attempt_type", e.target.value as FailedAttemptType | "")
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="LOGIN">Login</option>
                <option value="FINANCIAL_TRANSACTION">Financial Transaction</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="user-id" className="text-xs font-medium text-muted-foreground">
                User ID
              </label>
              <input
                id="user-id"
                defaultValue={filters.user_id}
                onChange={(e) => handleFilterChange("user_id", e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="transaction-type" className="text-xs font-medium text-muted-foreground">
                Transaction Type
              </label>
              <select
                id="transaction-type"
                defaultValue={filters.transaction_type}
                onChange={(e) =>
                  handleFilterChange("transaction_type", e.target.value)
                }
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="DEPOSIT">Deposit</option>
                <option value="WITHDRAWAL">Withdrawal</option>
                <option value="TRANSFER">Transfer</option>
                <option value="REVERSAL">Reversal</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="account-id" className="text-xs font-medium text-muted-foreground">
                Account ID
              </label>
              <input
                id="account-id"
                defaultValue={filters.account_id}
                onChange={(e) => handleFilterChange("account_id", e.target.value)}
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
            <div className="md:col-span-5 flex items-end">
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
          title="Failed Attempts"
          description={
            attempts.length === 0
              ? "No failed attempts found."
              : `${pagination.total_items} failed attempt${pagination.total_items === 1 ? "" : "s"} found.`
          }
        />
        <CardContent>
          {attempts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <ShieldAlert className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No failed attempts
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no failed attempts matching your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Attempt ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      User
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      User Email
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      User ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Attempt Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Transaction Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Account ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Attempted Amount
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Failure Reason
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      IP Address
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Timestamp
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((attempt) => (
                    <tr
                      key={attempt.failed_attempt_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs">
                        {attempt.failed_attempt_id}
                      </td>
                      <td className="px-4 py-3">
                        {attempt.user_name ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {attempt.user_email ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {attempt.user_id ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={attemptTypeVariant(attempt.attempt_type)}>
                          {attempt.attempt_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {attempt.transaction_type ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {attempt.account_id ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {attempt.attempted_amount ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="line-clamp-2 block max-w-xs">
                          {attempt.failure_reason}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {attempt.ip_address ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <DateDisplay date={attempt.created_at} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {attempts.length > 0 && (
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
