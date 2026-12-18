import { useCallback, useEffect, useState } from "react"
import { FileText } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { Pagination } from "../../components/ui/Pagination"
import { journalEntriesService } from "../../services/journal-entries.service"
import type { JournalEntryItem, JournalEntryTransactionType } from "../../types"

function transactionTypeVariant(type: JournalEntryTransactionType) {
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

interface JournalEntryFilters {
  transaction_id: string
  transaction_type: JournalEntryTransactionType | ""
  from: string
  to: string
  page: number
  page_size: number
  order: string
}

const DEFAULT_FILTERS: JournalEntryFilters = {
  transaction_id: "",
  transaction_type: "",
  from: "",
  to: "",
  page: 1,
  page_size: 20,
  order: "desc",
}

export function JournalEntries() {
  const [filters, setFilters] = useState<JournalEntryFilters>({ ...DEFAULT_FILTERS })
  const [entries, setEntries] = useState<JournalEntryItem[]>([])
  const [pagination, setPagination] = useState({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadJournalEntries = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params: Record<string, unknown> = {
        page: filters.page,
        page_size: filters.page_size,
        order: filters.order,
      }
      if (filters.transaction_id) {
        params.transaction_id = filters.transaction_id
      }
      if (filters.transaction_type) {
        params.transaction_type = filters.transaction_type
      }
      if (filters.from) {
        params.from = filters.from
      }
      if (filters.to) {
        params.to = filters.to
      }
      const result = await journalEntriesService.list(params)
      setEntries(result.items)
      setPagination(result.pagination)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load journal entries.")
    } finally {
      setLoading(false)
    }
  }, [filters])

  useEffect(() => {
    loadJournalEntries()
  }, [loadJournalEntries])

  const handleFilterChange = (key: keyof JournalEntryFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))
  }

  const handleResetFilters = () => {
    setFilters({ ...DEFAULT_FILTERS })
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <FileText className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading journal entries...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {error && (
        <Alert variant="error" title="Unable to load journal entries">
          {error}
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Journal Entries</h2>
          <p className="text-muted-foreground mt-1">
            Review accounting journal entries.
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
              <label htmlFor="transaction-id" className="text-xs font-medium text-muted-foreground">
                Transaction ID
              </label>
              <input
                id="transaction-id"
                defaultValue={filters.transaction_id}
                onChange={(e) =>
                  handleFilterChange("transaction_id", e.target.value)
                }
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
                  handleFilterChange("transaction_type", e.target.value as JournalEntryTransactionType | "")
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
          title="Journal Entries"
          description={
            entries.length === 0
              ? "No journal entries found."
              : `${pagination.total_items} journal entr${pagination.total_items === 1 ? "y" : "ies"} found.`
          }
        />
        <CardContent>
          {entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <FileText className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No journal entries
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                There are no journal entries matching your filters.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Entry ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Transaction ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Type
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Amount
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Fee
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Total Debit
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Total Credit
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Lines
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Entry Date
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr
                      key={entry.journal_entry_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs">
                        {entry.journal_entry_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {entry.transaction_id}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={transactionTypeVariant(entry.transaction_type)}>
                          {entry.transaction_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {entry.transaction_status}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {entry.transaction_amount}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {entry.fee_amount}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {entry.total_debit}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {entry.total_credit}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {entry.line_count}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        <DateDisplay date={entry.entry_date} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/admin/journal-entries/${entry.journal_entry_id}`}
                          className="text-primary hover:underline"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
        {entries.length > 0 && (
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
