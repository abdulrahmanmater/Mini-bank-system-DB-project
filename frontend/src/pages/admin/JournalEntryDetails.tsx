import { useCallback, useEffect, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { ArrowLeft, FileText, ShieldAlert } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { journalEntriesService } from "../../services/journal-entries.service"
import type { JournalEntryLineItem } from "../../types"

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

function typeVariant(type: string) {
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

export function JournalEntryDetails() {
  const { journal_entry_id } = useParams<{ journal_entry_id: string }>()
  const navigate = useNavigate()
  const [entry, setEntry] = useState<{
    journal_entry_id: string
    transaction_id: string
    transaction_type: string
    transaction_status: string
    transaction_amount: string
    fee_amount: string
    description: string | null
    entry_date: string
    total_debit: string
    total_credit: string
    line_count: number
  } | null>(null)
  const [lines, setLines] = useState<JournalEntryLineItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const loadJournalEntry = useCallback(async () => {
    if (!journal_entry_id) {
      setNotFound(true)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    setNotFound(false)
    try {
      const result = await journalEntriesService.get(journal_entry_id)
      if (!result.journal_entry) {
        setNotFound(true)
        return
      }
      setEntry(result.journal_entry)
      setLines(result.lines)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status: number }).status === 404) {
        setNotFound(true)
      } else {
        setError(err instanceof Error ? err.message : "Failed to load journal entry details.")
      }
    } finally {
      setLoading(false)
    }
  }, [journal_entry_id])

  useEffect(() => {
    loadJournalEntry()
  }, [loadJournalEntry])

  const goBack = () => navigate("/admin/journal-entries")

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <FileText className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading journal entry...</p>
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-sm">
          <CardHeader className="text-center" title="Journal Entry Not Found" />
          <CardContent className="text-center space-y-4">
            <ShieldAlert className="mb-3 h-8 w-8 text-destructive mx-auto" />
            <p className="text-muted-foreground">
              We couldn't find a journal entry with ID{" "}
              <span className="font-mono">{journal_entry_id}</span>.
            </p>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={goBack} className="w-full">
              Back to Journal Entries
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
          <CardHeader className="text-center" title="Unable to Load Journal Entry" />
          <CardContent className="text-center space-y-4">
            <Alert variant="error">{error}</Alert>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={loadJournalEntry} className="w-full">
              Try Again
            </Button>
            <Button variant="ghost" onClick={goBack} className="w-full">
              Back to Journal Entries
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (!entry) {
    return null
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={goBack}
          >
            <ArrowLeft className="h-4 w-4 mr-2" rotate={180} />
            Back to Journal Entries
          </Button>
          <h2 className="text-2xl font-bold tracking-tight mt-4">
            Journal Entry Details
          </h2>
          <p className="text-muted-foreground mt-1">
            Entry {entry.journal_entry_id}
          </p>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Journal Entry Metadata */}
      <Card>
        <CardHeader title="Journal Entry" />
        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Entry ID
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {entry.journal_entry_id}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Transaction ID
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {entry.transaction_id}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Type
              </p>
              <Badge variant={typeVariant(entry.transaction_type)}>
                {entry.transaction_type}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Transaction Status
              </p>
              <Badge variant={statusVariant(entry.transaction_status)}>
                {entry.transaction_status}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Amount
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {entry.transaction_amount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Fee
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {entry.fee_amount}
              </p>
            </div>
            <div className="md:col-span-2">
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Description
              </p>
              <p className="text-sm font-medium text-foreground">
                {entry.description ?? (
                  <span className="text-muted-foreground">—</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Entry Date
              </p>
              <p className="text-sm font-medium text-foreground">
                <DateDisplay date={entry.entry_date} />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Line Count
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {entry.line_count}
              </p>
            </div>
            <div className="md:col-span-3 bg-muted/50 p-3 rounded-lg">
              <div className="flex justify-between mb-1">
                <span className="text-xs font-medium text-muted-foreground">
                  Total Debit
                </span>
                <p className="text-sm font-medium text-foreground font-mono text-right">
                  {entry.total_debit}
                </p>
              </div>
              <div className="flex justify-between">
                <span className="text-xs font-medium text-muted-foreground">
                  Total Credit
                </span>
                <p className="text-sm font-medium text-foreground font-mono text-right">
                  {entry.total_credit}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Accounting Lines */}
      <Card>
        <CardHeader title="Accounting Lines" />
        <CardContent>
          {lines.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <FileText className="mb-3 h-8 w-8 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">
                No accounting lines
              </h3>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-border">
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Line ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Account Code
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Account Name
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Category
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                      Bank Account ID
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Debit
                    </th>
                    <th className="px-4 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider text-right">
                      Credit
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr
                      key={line.journal_entry_line_id}
                      className="border-b border-border hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-xs">
                        {line.journal_entry_line_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {line.account_code}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {line.account_name}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {line.account_category}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {line.bank_account_id ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {line.debit}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-right">
                        {line.credit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
