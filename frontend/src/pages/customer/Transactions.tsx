import { useCallback, useEffect, useState } from "react"
import { List } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { transactionsService } from "../../services/transactions.service"
import { accountsService } from "../../services/accounts.service"
import type { Transaction, Account } from "../../types"

type TransactionType = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER" | "REVERSAL"
type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED"

interface TransactionFilters {
  account_id: string
  transaction_type: TransactionType | ""
  status: TransactionStatus | ""
  from: string
  to: string
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: TransactionFilters = {
  account_id: "",
  transaction_type: "",
  status: "",
  from: "",
  to: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

function transactionTypeVariant(type: string) {
  switch (type) {
    case "DEPOSIT":
      return "success"
    case "WITHDRAWAL":
      return "danger"
    case "TRANSFER":
      return "default"
    case "REVERSAL":
      return "warning"
    default:
      return "secondary"
  }
}

function statusVariant(status: string) {
  switch (status) {
    case "COMPLETED":
      return "success"
    case "FAILED":
      return "danger"
    case "PENDING":
      return "warning"
    case "REVERSED":
      return "secondary"
    default:
      return "secondary"
  }
}

export function Transactions() {
  const [filters, setFilters] = useState<TransactionFilters>({ ...DEFAULT_FILTERS })
  const [customerAccounts, setCustomerAccounts] = useState<Account[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [accountsResult, transactionsResult] = await Promise.all([
        accountsService.list({ page_size: 100 }),
        transactionsService.list({
          account_id: filters.account_id || undefined,
          transaction_type: filters.transaction_type || undefined,
          status: filters.status || undefined,
          from: filters.from || undefined,
          to: filters.to || undefined,
          page: filters.page,
          page_size: filters.page_size,
          order: filters.order,
        }),
      ])
      setCustomerAccounts(accountsResult.items)
      setTransactions(transactionsResult.items)
      setPagination(transactionsResult.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load transactions.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadData()
  }, [loadData])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <List className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading transactions...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load transactions">
          {error}
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Transaction History</h2>
          <p className="text-muted-foreground mt-1">
            Your deposit, withdrawal, transfer, and reversal history.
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
          <form onChange={handleFilterChange} className="grid gap-3 md:grid-cols-6">
            <div className="flex flex-col gap-1">
              <label htmlFor="account" className="text-xs font-medium text-muted-foreground">
                Account
              </label>
              <select
                id="account"
                defaultValue={filters.account_id}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All Accounts</option>
                {customerAccounts.map((acc) => (
                  <option key={acc.account_id} value={acc.account_id}>
                    {acc.account_number} ({acc.account_type.name})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="type" className="text-xs font-medium text-muted-foreground">
                Type
              </label>
              <select
                id="type"
                defaultValue={filters.transaction_type}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All Types</option>
                <option value="DEPOSIT">Deposit</option>
                <option value="WITHDRAWAL">Withdrawal</option>
                <option value="TRANSFER">Transfer</option>
                <option value="REVERSAL">Reversal</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="status" className="text-xs font-medium text-muted-foreground">
                Status
              </label>
              <select
                id="status"
                defaultValue={filters.status}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="COMPLETED">Completed</option>
                <option value="FAILED">Failed</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="from" className="text-xs font-medium text-muted-foreground">
                From
              </label>
              <input
                id="from"
                type="date"
                defaultValue={filters.from}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="to" className="text-xs font-medium text-muted-foreground">
                To
              </label>
              <input
                id="to"
                type="date"
                defaultValue={filters.to}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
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
          title="Transactions"
          description={
            transactions.length === 0
              ? "No transactions found."
              : `${pagination.total_items} transaction(s) found.`
          }
        />
        <CardContent>
          {transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <List className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No transactions
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no transactions matching your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Date
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Amount
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Fee
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Total
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Source → Destination
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Description
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((tx) => (
                    <tr
                      key={tx.transaction_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <DateDisplay date={tx.created_at} showTime />
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={transactionTypeVariant(tx.transaction_type)}>
                          {tx.transaction_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Money amount={tx.amount} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Money amount={tx.fee_amount} variant="muted" />
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        <Money
                          amount={tx.total_amount}
                          variant={tx.total_amount.startsWith("-") ? "negative" : "positive"}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(tx.status)}>
                          {tx.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-sm font-mono text-muted-foreground">
                        {tx.source_account_id ?? "—"} →{" "}
                        {tx.destination_account_id ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        {tx.description ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {transactions.length > 0 && (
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

  function handleFilterChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    setFilters((prev) => ({
      ...prev,
      account_id: (formData.get("account") as string) || "",
      transaction_type: (formData.get("type") as TransactionType) || "",
      status: (formData.get("status") as TransactionStatus) || "",
      from: (formData.get("from") as string) || "",
      to: (formData.get("to") as string) || "",
      page: 1,
    }))
  }
}
