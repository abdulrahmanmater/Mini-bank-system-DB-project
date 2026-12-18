import { useCallback, useEffect, useRef, useState } from "react"
import { useParams, useNavigate } from "react-router-dom"
import { Search, Filter, ArrowRight, RefreshCw } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { statementsService } from "../../services/statements.service"
import type { StatementResult } from "../../types"

type StatementStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED"
type StatementType = "DEPOSIT" | "WITHDRAWAL" | "TRANSFER" | "REVERSAL"

interface StatementFilters {
  from: string
  to: string
  transaction_type: StatementType | ""
  status: StatementStatus | ""
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: StatementFilters = {
  from: "",
  to: "",
  transaction_type: "",
  status: "",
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

function debitCreditVariant(type: "DEBIT" | "CREDIT") {
  return type === "CREDIT" ? "positive" : "negative"
}

export function AccountStatement() {
  const { account_id } = useParams<{ account_id: string }>()
  const navigate = useNavigate()
  const filtersRef = useRef<StatementFilters>({ ...DEFAULT_FILTERS })
  const [statement, setStatement] = useState<StatementResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const loadStatement = useCallback(async () => {
    if (!account_id) {
      setNotFound(true)
      setLoading(false)
      return
    }
    const f = filtersRef.current
    setLoading(true)
    setError(null)
    setNotFound(false)
    try {
      const result = await statementsService.get(account_id, {
        from: f.from || undefined,
        to: f.to || undefined,
        transaction_type: f.transaction_type || undefined,
        status: f.status || undefined,
        page: f.page,
        page_size: f.page_size,
        order: f.order,
      })
      setStatement(result)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status: number }).status === 404) {
        setNotFound(true)
      } else {
        setError(err instanceof Error ? err.message : "Failed to load statement.")
      }
    } finally {
      setLoading(false)
    }
  }, [account_id])

  useEffect(() => {
    loadStatement()
  }, [loadStatement])

  const goBack = () => navigate(-1)

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <RefreshCw className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading statement...</p>
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-sm">
          <CardHeader className="text-center" title="Account Not Found" />
          <CardContent className="text-center space-y-4">
            <Search className="mb-3 h-8 w-8 text-destructive mx-auto" />
            <p className="text-muted-foreground">
              We couldn't find an account with ID{" "}
              <span className="font-mono">{account_id}</span>.
            </p>
          </CardContent>
          <CardFooter>
            <Button onClick={goBack} className="w-full">
              Back to Accounts
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-sm">
          <CardHeader className="text-center" title="Unable to Load Statement" />
          <CardContent className="text-center space-y-4">
            <Alert variant="error">{error}</Alert>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={loadStatement} className="w-full">
              Try Again
            </Button>
            <Button variant="ghost" onClick={goBack} className="w-full">
              Back to Accounts
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (!statement) {
    return null
  }

  const { summary, items, pagination, account_number, from, to } = statement

  const hasFilters = Boolean(from || to || filtersRef.current.transaction_type || filtersRef.current.status)

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Account Statement</h2>
          <p className="text-muted-foreground mt-1">
            Account {account_number}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={goBack}>
            <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
            Back
          </Button>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Summary cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Opening Balance
            </p>
            <p className="text-sm font-medium text-foreground">
              <Money amount={summary.opening_balance} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Closing Balance
            </p>
            <p className="text-sm font-medium text-foreground">
              <Money amount={summary.closing_balance} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Total Debits
            </p>
            <p className="text-sm font-medium text-foreground text-destructive">
              <Money amount={summary.total_debits} />
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wider">
              Total Credits
            </p>
            <p className="text-sm font-medium text-foreground text-green-600">
              <Money amount={summary.total_credits} />
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Net change */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground uppercase tracking-wider">
            Net Change
          </p>
          <p className="text-sm font-medium text-foreground">
            <Money
              amount={summary.net_change}
              variant={summary.net_change.startsWith("-") ? "negative" : "positive"}
            />
          </p>
        </div>
      </div>

      {/* Filters */}
      <Card className="border border-border">
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-3">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">Filters</h3>
          </div>
          <form onChange={handleFilterChange} className="grid gap-3 md:grid-cols-6">
            <div className="flex flex-col gap-1">
              <label htmlFor="from" className="text-xs font-medium text-muted-foreground">
                From
              </label>
              <input
                id="from"
                type="date"
                defaultValue={filtersRef.current.from}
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
                defaultValue={filtersRef.current.to}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="transaction_type" className="text-xs font-medium text-muted-foreground">
                Type
              </label>
              <select
                id="transaction_type"
                defaultValue={filtersRef.current.transaction_type}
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
                defaultValue={filtersRef.current.status}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="COMPLETED">Completed</option>
                <option value="FAILED">Failed</option>
                <option value="REVERSED">Reversed</option>
              </select>
            </div>
            <div className="flex flex-col gap-1 md:col-span-2">
              <label htmlFor="order" className="text-xs font-medium text-muted-foreground">
                Order
              </label>
              <select
                id="order"
                defaultValue={filtersRef.current.order}
                className="h-9 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="desc">Newest First</option>
                <option value="asc">Oldest First</option>
              </select>
            </div>
            <div className="md:col-span-2 flex items-end">
              <Button type="submit" className="w-full">
                Apply
              </Button>
            </div>
          </form>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                filtersRef.current = { ...DEFAULT_FILTERS }
                loadStatement()
              }}
            >
              Clear Filters
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Statement items */}
      <Card>
        <CardHeader
          title="Transactions"
          description={
            items.length === 0
              ? "No transactions found for the selected period."
              : `${pagination.total_items} transaction(s) found.`
          }
        />
        <CardContent>
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Search className="mb-3 h-8 w-8 text-muted-foreground" />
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
                      Running Balance
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Description
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.transaction_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <DateDisplay date={item.entry_date} showTime />
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={transactionTypeVariant(item.transaction_type)}>
                          {item.transaction_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Money
                          amount={item.amount}
                          variant={debitCreditVariant(item.type)}
                        />
                        <span className="ml-1 text-xs text-muted-foreground">
                          {item.type}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        <Money amount={item.running_balance} />
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            item.status === "COMPLETED"
                              ? "success"
                              : item.status === "FAILED"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {item.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {item.description ?? (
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
        {items.length > 0 && (
          <CardFooter>
            <Pagination
              page={pagination.page}
              page_size={pagination.page_size}
              total_items={pagination.total_items}
              total_pages={pagination.total_pages}
              onPageChange={(nextPage) => {
                filtersRef.current.page = nextPage
                loadStatement()
              }}
            />
          </CardFooter>
        )}
      </Card>

      {/* Per-type summary */}
      {summary.by_type.length > 0 && (
        <Card>
          <CardHeader title="Summary by Type" />
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground">
                      Count
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground text-right">
                      Total Debit
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground text-right">
                      Total Credit
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {summary.by_type.map((bucket) => (
                    <tr
                      key={`${bucket.transaction_type}-${bucket.count}`}
                      className="border-b border-border"
                    >
                      <td className="px-4 py-3">{bucket.transaction_type}</td>
                      <td className="px-4 py-3">{bucket.count}</td>
                      <td className="px-4 py-3 text-right text-destructive">
                        <Money amount={bucket.total_debit} />
                      </td>
                      <td className="px-4 py-3 text-right text-green-600">
                        <Money amount={bucket.total_credit} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )

  function handleFilterChange(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    filtersRef.current = {
      ...filtersRef.current,
      from: (formData.get("from") as string) || "",
      to: (formData.get("to") as string) || "",
      transaction_type: (formData.get("transaction_type") as StatementType) || "",
      status: (formData.get("status") as StatementStatus) || "",
      order: (formData.get("order") as string) || "desc",
      page: 1,
    }
    loadStatement()
  }
}
