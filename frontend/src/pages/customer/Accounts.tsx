import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowRight, Search } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { EmptyState } from "../../components/ui/EmptyState"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { cn } from "../../utils/cn"
import { accountsService } from "../../services/accounts.service"
import type { Account, AccountStatus } from "../../types"

function accountStatusVariant(status: AccountStatus) {
  switch (status) {
    case "ACTIVE":
      return "success"
    case "FROZEN":
      return "warning"
    case "CLOSED":
      return "danger"
  }
}

export function Accounts() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("")
  const [accounts, setAccounts] = useState<Account[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadAccounts = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, unknown> = {
        page,
        page_size: 20,
        order: "desc",
      }
      if (statusFilter) {
        params.status = statusFilter
      }
      const result = await accountsService.list(params)
      setAccounts(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load accounts.",
      )
    } finally {
      setLoading(false)
    }
  }, [page, statusFilter])

  useEffect(() => {
    loadAccounts()
  }, [loadAccounts])

  const columns = [
    { key: "account_number", header: "Account Number", className: "font-medium" },
    { key: "account_type.name", header: "Account Type" },
    { key: "balance", header: "Balance", className: "text-right" },
    { key: "status", header: "Status" },
    { key: "opened_at", header: "Opened At" },
    { key: "actions", header: "Actions", className: "text-right" },
  ]

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Search className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading accounts...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load accounts">
          {error}
        </Alert>
      )}

      <div>
        <h2 className="text-2xl font-bold tracking-tight">My Accounts</h2>
        <p className="text-muted-foreground mt-1">
          Your bank accounts with Mini Bank.
        </p>
      </div>

      <div className="flex flex-col gap-4 md:flex-row md:items-center justify-between">
        <div className="flex items-center gap-2">
          <label htmlFor="status-filter" className="text-sm text-muted-foreground">
            Filter by status
          </label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter((e.target.value as AccountStatus | "") ?? "")
              setPage(1)
            }}
            className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="">All</option>
            <option value="ACTIVE">Active</option>
            <option value="FROZEN">Frozen</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>
      </div>

      <Card>
        <CardContent>
          {accounts.length === 0 ? (
            <EmptyState
              icon={
                statusFilter ? (
                  <Search className="mb-4 h-8 w-8 text-muted-foreground" />
                ) : undefined
              }
              title={
                statusFilter
                  ? `No ${statusFilter.toLowerCase()} accounts`
                  : "No accounts found"
              }
              description={
                statusFilter
                  ? "No accounts match the selected status filter."
                  : "You don't have any bank accounts yet. Contact bank staff to open an account."
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    {columns.map((column) => (
                      <th
                        key={column.key}
                        className={cn(
                          "px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider",
                          column.className,
                        )}
                      >
                        {column.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr
                      key={account.account_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/customer/accounts/${account.account_id}`}
                          className="text-primary hover:underline"
                        >
                          {account.account_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        {account.account_type.name}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Money amount={account.balance} />
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={accountStatusVariant(account.status)}>
                          {account.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <DateDisplay date={account.opened_at} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            navigate(
                              `/customer/accounts/${account.account_id}`,
                            )
                          }
                        >
                          Details <ArrowRight className="h-4 w-4 ml-1" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {accounts.length > 0 && (
          <CardFooter>
            <Pagination
              page={pagination.page}
              page_size={pagination.page_size}
              total_items={pagination.total_items}
              total_pages={pagination.total_pages}
              onPageChange={setPage}
            />
          </CardFooter>
        )}
      </Card>
    </div>
  )
}
