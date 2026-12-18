import { useCallback, useEffect, useState } from "react"
import { useParams, useNavigate, Link } from "react-router-dom"
import { ArrowLeft, List, ShieldAlert, RefreshCw } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Input } from "../../components/ui/Input"
import { Money } from "../../components/ui/Money"
import { DateDisplay } from "../../components/ui/DateDisplay"
import { transactionsService } from "../../services/transactions.service"
import type { TransactionDetails } from "../../types"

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

function generateIdempotencyKey(): string {
  return crypto.randomUUID()
}

interface ReversalDialogState {
  open: boolean
  reason: string
}

// Employee-facing transaction details includes staff-only fields that the
// shared TransactionDetails type intentionally omits for customer responses.
interface EmployeeTransactionDetails extends TransactionDetails {
  initiated_by_user_id: string
  processed_by_employee_id: string | null
}

export function TransactionDetails() {
  const { transaction_id } = useParams<{ transaction_id: string }>()
  const navigate = useNavigate()
  const [transaction, setTransaction] = useState<EmployeeTransactionDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [reversalDialog, setReversalDialog] = useState<ReversalDialogState>({
    open: false,
    reason: "",
  })
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null)
  const [reversalError, setReversalError] = useState<string | null>(null)
  const [reversed, setReversed] = useState<boolean | null>(null)
  const [reversalInfo, setReversalInfo] = useState<string | null>(null)

  const loadTransaction = useCallback(async () => {
    if (!transaction_id) {
      setNotFound(true)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    setNotFound(false)
    try {
      const result = await transactionsService.get(transaction_id)
      setTransaction(result.transaction as EmployeeTransactionDetails)
    } catch (err) {
      if (err instanceof Error && "status" in err && (err as { status: number }).status === 404) {
        setNotFound(true)
      } else {
        setError(err instanceof Error ? err.message : "Failed to load transaction.")
      }
    } finally {
      setLoading(false)
    }
  }, [transaction_id])

  useEffect(() => {
    loadTransaction()
  }, [loadTransaction])

  const canReverse =
    transaction != null &&
    (transaction.transaction_type === "DEPOSIT" ||
      transaction.transaction_type === "WITHDRAWAL" ||
      transaction.transaction_type === "TRANSFER") &&
    transaction.status === "COMPLETED"

  const openReversalDialog = () => {
    setReversalDialog({ open: true, reason: "" })
    setIdempotencyKey(generateIdempotencyKey())
    setReversalError(null)
  }

  const handleReasonChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const reason = event.target.value
    setReversalDialog((prev) => ({ ...prev, reason }))
    setIdempotencyKey(generateIdempotencyKey())
    setReversalError(null)
  }

  const handleReverse = async () => {
    const reason = reversalDialog.reason.trim()
    if (!reason) return
    if (!transaction_id) return

    setSubmitting(true)
    setReversalError(null)

    try {
      const response = await transactionsService.reverse(
        transaction_id,
        { reason },
        idempotencyKey!,
      )
      const { replayed } = response
      setReversed(true)
      setReversalDialog({ open: false, reason: "" })
      setIdempotencyKey(null)

      await loadTransaction()

      if (replayed) {
        setReversalInfo(
          "This reversal was already processed with this Idempotency-Key. The original result is shown below.",
        )
      }
    } catch (err) {
      if (err instanceof Error && "status" in err) {
        const apiErr = err as { status: number; message: string }
        setReversalError(apiErr.message || "Reversal failed. Please try again.")
      } else {
        setReversalError(err instanceof Error ? err.message : "Reversal failed. Please try again.")
      }
    } finally {
      setSubmitting(false)
    }
  }

  const goBack = () => navigate(-1)

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <List className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading transaction...</p>
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <Card className="w-full md:w-[440px] shadow-sm">
          <CardHeader className="text-center" title="Transaction Not Found" />
          <CardContent className="text-center space-y-4">
            <ShieldAlert className="mb-3 h-8 w-8 text-destructive mx-auto" />
            <p className="text-muted-foreground">
              We couldn't find a transaction with ID{" "}
              <span className="font-mono">{transaction_id}</span>.
            </p>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={goBack} className="w-full">
              Back to Transactions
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
          <CardHeader className="text-center" title="Unable to Load Transaction" />
          <CardContent className="text-center space-y-4">
            <Alert variant="error">{error}</Alert>
          </CardContent>
          <CardFooter>
            <Button variant="outline" onClick={loadTransaction} className="w-full">
              Try Again
            </Button>
            <Button variant="ghost" onClick={goBack} className="w-full">
              Back to Transactions
            </Button>
          </CardFooter>
        </Card>
      </div>
    )
  }

  if (!transaction) {
    return null
  }

  const reversedNotice = reversed ? (
    <div className="flex items-center gap-2 p-3 rounded-md bg-green-50 border border-green-100">
      <RefreshCw className="h-4 w-4 text-green-600" />
      <span className="text-sm text-green-900">
        Transaction has been reversed. A reversal transaction was created.
      </span>
    </div>
  ) : null

  const replayInfoNotice = reversalInfo ? (
    <div className="flex items-center gap-2 p-3 rounded-md bg-blue-50 border border-blue-100">
      <RefreshCw className="h-4 w-4 text-blue-600" />
      <span className="text-sm text-blue-900">{reversalInfo}</span>
    </div>
  ) : null

  return (
    <div className="space-y-6">
      {reversedNotice}
      {replayInfoNotice}

      <div>
        <h2 className="text-2xl font-bold tracking-tight">Transaction Details</h2>
        <p className="text-muted-foreground mt-1">
          Transaction {transaction.transaction_id}
        </p>
      </div>

      <Card>
        <CardHeader title="Transaction Information" />
        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Transaction ID
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {transaction.transaction_id}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Type
              </p>
              <Badge variant={typeVariant(transaction.transaction_type)}>
                {transaction.transaction_type}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Status
              </p>
              <Badge variant={statusVariant(transaction.status)}>
                {transaction.status}
              </Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Amount
              </p>
              <p className="text-sm font-medium text-foreground">
                <Money amount={transaction.amount} />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Fee
              </p>
              <p className="text-sm font-medium text-foreground text-muted-foreground">
                <Money amount={transaction.fee_amount} variant="muted" />
              </p>
            </div>
            <div className="md:col-span-2">
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Total Amount
              </p>
              <p className="text-sm font-medium text-foreground">
                <Money
                  amount={transaction.total_amount}
                  variant={transaction.total_amount.startsWith("-")
                    ? "negative"
                    : "positive"}
                />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Source Account
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {transaction.source_account_id ?? "—"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Destination Account
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {transaction.destination_account_id ?? "—"}
              </p>
            </div>
            <div className="md:col-span-2">
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Description
              </p>
              <p className="text-sm font-medium text-foreground">
                {transaction.description ?? (
                  <span className="text-muted-foreground">—</span>
                )}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Created At
              </p>
              <p className="text-sm font-medium text-foreground">
                <DateDisplay date={transaction.created_at} showTime />
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Completed At
              </p>
              <p className="text-sm font-medium text-foreground">
                {transaction.completed_at ? (
                  <DateDisplay date={transaction.completed_at} showTime />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </p>
            </div>
            {transaction.reference_transaction_id && (
              <div className="md:col-span-2">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Reference Transaction
                </p>
                <p className="text-sm font-medium text-foreground font-mono">
                  {transaction.reference_transaction_id}
                </p>
              </div>
            )}
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wider">
                Processed By Employee
              </p>
              <p className="text-sm font-medium text-foreground font-mono">
                {transaction.processed_by_employee_id ?? "—"}
              </p>
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex justify-between">
          <Button variant="outline" onClick={goBack} className="w-full md:w-auto">
            <ArrowLeft className="h-4 w-4 mr-2" rotate={180} />
            Back to Transactions
          </Button>
          {canReverse && (
            <Button
              variant="outline"
              onClick={openReversalDialog}
              disabled={submitting}
              className="w-full md:w-auto"
            >
              Reverse Transaction
            </Button>
          )}
        </CardFooter>
      </Card>

      <div className="flex justify-end">
        <Link to="/employee/transactions">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" rotate={180} />
            Back to History
          </Button>
        </Link>
      </div>

      {/* Reversal confirmation dialog */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center"
        aria-hidden={!reversalDialog.open ? "true" : undefined}
      >
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setReversalDialog({ open: false, reason: "" })} />
        <div className="bg-card p-6 rounded-lg shadow-lg w-full md:w-[440px] border border-border">
          <CardHeader className="mb-4" title="Confirm Reversal" />
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Reversing transaction <span className="font-mono">{transaction.transaction_id}</span> ({transaction.transaction_type}).
            </p>
            <div className="flex flex-col gap-1">
              <label htmlFor="reversal-reason" className="text-sm font-medium text-foreground">
                Reason
              </label>
              <Input
                id="reversal-reason"
                type="text"
                value={reversalDialog.reason}
                onChange={handleReasonChange}
                placeholder="Enter a reason for the reversal (1-255 characters)"
                disabled={submitting}
                maxLength={255}
              />
              {reversalError && (
                <p className="text-sm text-destructive" role="alert">
                  {reversalError}
                </p>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              This action cannot be undone. The original transaction will be marked as reversed and a new reversal transaction will be created.
            </p>
          </CardContent>
          <CardFooter className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setReversalDialog({ open: false, reason: "" })}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleReverse}
              disabled={submitting || !reversalDialog.reason.trim()}
            >
              {submitting ? "Processing..." : "Confirm Reversal"}
            </Button>
          </CardFooter>
        </div>
      </div>
    </div>
  )
}
