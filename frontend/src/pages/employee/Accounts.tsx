import { useCallback, useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { Search } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { EmptyState } from "../../components/ui/EmptyState"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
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

interface AccountFilters {
  customer_id: string
  status: AccountStatus | ""
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: AccountFilters = {
  customer_id: "",
  status: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

export function Accounts() {
  const navigate = useNavigate()
  const [filters, setFilters] = useState<AccountFilters>({ ...DEFAULT_FILTERS })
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
        page: filters.page,
        page_size: filters.page_size,
        order: filters.order,
      }
      if (filters.customer_id) {
        params.customer_id = filters.customer_id
      }
      if (filters.status) {
        params.status = filters.status
      }
      const result = await accountsService.list(params)
      setAccounts(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load accounts.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadAccounts()
  }, [loadAccounts])

  const handleFilterChange = (key: keyof AccountFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))
  }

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

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Accounts</h2>
          <p className="text-muted-foreground mt-1">
            Manage bank accounts for all customers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setFilters({ ...DEFAULT_FILTERS })}>
            Clear Filters
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="border border-border">
        <CardContent className="p-4">
          <form className="grid gap-3 md:grid-cols-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="customer-id" className="text-xs font-medium text-muted-foreground">
                Customer ID
              </label>
              <input
                id="customer-id"
                type="text"
                defaultValue={filters.customer_id}
                onChange={(e) => handleFilterChange("customer_id", e.target.value)}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                placeholder="e.g. 123"
              />
              <p className="text-xs text-muted-foreground">
                Enter a customer ID to view their accounts
              </p>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="account-status" className="text-xs font-medium text-muted-foreground">
                Account Status
              </label>
              <select
                id="account-status"
                defaultValue={filters.status}
                onChange={(e) => handleFilterChange("status", e.target.value as AccountStatus | "")}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All</option>
                <option value="ACTIVE">Active</option>
                <option value="FROZEN">Frozen</option>
                <option value="CLOSED">Closed</option>
              </select>
            </div>
            <div className="md:col-span-2 flex items-end">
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
          title="Accounts"
          description={
            accounts.length === 0
              ? "No accounts found."
              : `${pagination.total_items} account(s) found.`
          }
        />
        <CardContent>
          {accounts.length === 0 ? (
            <EmptyState
              icon={<Search className="mb-4 h-8 w-8 text-muted-foreground" />}
              title={
                filters.customer_id || filters.status
                  ? "No accounts match the selected filters"
                  : "No accounts found"
              }
              description={
                filters.customer_id || filters.status
                  ? "Try adjusting your filters to find accounts."
                  : "No bank accounts exist yet. Open an account for a customer to get started."
              }
              action={
                filters.customer_id || filters.status ? null : (
                  <Button onClick={() => navigate("/employee/accounts/open")}>
                    Open Account
                  </Button>
                )
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Account Number
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Account Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Customer ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Balance
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Opened At
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Actions
                    </th>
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
                          to={`/employee/accounts/${account.account_id}`}
                          className="text-primary hover:underline"
                        >
                          {account.account_number}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        {account.account_type.name}
                      </td>
                      <td className="px-4 py-3">
                        {account.customer_id}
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
                            navigate(`/employee/accounts/${account.account_id}`)
                          }
                        >
                          Details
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
