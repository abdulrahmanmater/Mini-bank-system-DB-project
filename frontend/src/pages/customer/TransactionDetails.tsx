import { useCallback, useEffect, useState } from "react"
import { useParams, useNavigate, Link } from "react-router-dom"
import { ArrowRight, List, ShieldAlert } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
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

export function TransactionDetails() {
  const { transaction_id } = useParams<{ transaction_id: string }>()
  const navigate = useNavigate()
  const [transaction, setTransaction] = useState<TransactionDetails | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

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
      setTransaction(result.transaction)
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

  return (
    <div className="space-y-6">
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
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Link to="/customer/transactions">
          <Button variant="outline" size="sm">
            <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
            Back to History
          </Button>
        </Link>
      </div>
    </div>
  )
}
