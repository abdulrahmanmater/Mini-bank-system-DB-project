import { useCallback, useEffect, useState } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import { ArrowRight, Banknote } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Input } from "../../components/ui/Input"
import { Money } from "../../components/ui/Money"
import { AccountPicker } from "../../components/AccountPicker"
import { transactionsService } from "../../services/transactions.service"
import { feesService } from "../../services/fees.service"
import type { DepositBody, Fee } from "../../types"

function generateIdempotencyKey(): string {
  return crypto.randomUUID()
}

interface DepositFormData {
  destination_account_id: string
  amount: string
  description: string
}

const INITIAL_FORM: DepositFormData = {
  destination_account_id: "",
  amount: "",
  description: "",
}

function getDepositFee(fees: Fee[]): string | null {
  const record = fees.find((f) => f.transaction_type === "DEPOSIT")
  return record ? record.fee_amount : null
}

export function Deposits() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { accountId?: string } | undefined
  const [form, setForm] = useState<DepositFormData>({ ...INITIAL_FORM })
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null)
  const [fees, setFees] = useState<Fee[]>([])
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submittedTransaction, setSubmittedTransaction] = useState<{
    transaction_id: string
    transaction_type: string
    status: string
    source_account_id: string | null
    destination_account_id: string | null
    amount: string
    fee_amount: string
    total_amount: string
    description: string | null
    created_at: string
    completed_at: string | null
    replayed: boolean
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof DepositFormData, string>>
  >({})

  const loadFees = useCallback(async () => {
    try {
      const result = await feesService.list()
      setFees(result.fees)
    } catch {
      setFees([])
    }
  }, [])

  useEffect(() => {
    loadFees()
  }, [loadFees])

  useEffect(() => {
    const accountId = state?.accountId
    if (accountId && !form.destination_account_id) {
      setForm((prev) => ({ ...prev, destination_account_id: accountId.trim() }))
    }
  }, [state, form.destination_account_id])

  const depositFee = getDepositFee(fees)

  const handleChange = (
    key: keyof DepositFormData,
    value: string,
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setIdempotencyKey(null)
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  const resetForNewDeposit = () => {
    setForm({ ...INITIAL_FORM })
    setIdempotencyKey(generateIdempotencyKey())
    setSubmitted(false)
    setSubmittedTransaction(null)
    setError(null)
    setFieldErrors({})
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setFieldErrors({})

    const body: DepositBody = {
      destination_account_id: form.destination_account_id.trim(),
      amount: form.amount.trim(),
      description: form.description.trim() || undefined,
    }

    const key = idempotencyKey ?? generateIdempotencyKey()
    setIdempotencyKey(key)
    setLoading(true)

    try {
      const response = await transactionsService.deposit(body, key)
      const { transaction, replayed } = response
      setSubmitted(true)
      setSubmittedTransaction({
        transaction_id: transaction.transaction_id,
        transaction_type: transaction.transaction_type,
        status: transaction.status,
        source_account_id: transaction.source_account_id,
        destination_account_id: transaction.destination_account_id,
        amount: transaction.amount,
        fee_amount: transaction.fee_amount,
        total_amount: transaction.total_amount,
        description: transaction.description,
        created_at: transaction.created_at,
        completed_at: transaction.completed_at,
        replayed,
      })
    } catch (err) {
      setLoading(false)
      if (err instanceof Error && "status" in err) {
        const apiErr = err as {
          status: number
          message: string
          errors?: Array<{ field: string; message: string }>
        }

        if (apiErr.status === 400) {
          if (apiErr.errors) {
            for (const issue of apiErr.errors) {
              const field = issue.field.replace("body.", "") as keyof DepositFormData
              if (field in INITIAL_FORM) {
                setFieldErrors((prev) => ({ ...prev, [field]: issue.message }))
              }
            }
          }
          setError(apiErr.message || "Invalid deposit request. Please check your entries.")
          return
        }

        if (apiErr.status === 409) {
          setError(apiErr.message || "This deposit could not be completed due to a conflict with the account state.")
          return
        }

        if (apiErr.status === 403) {
          setError(apiErr.message || "You are not authorized to perform this deposit.")
          return
        }

        if (apiErr.status === 404) {
          setError(apiErr.message || "The destination account was not found.")
          return
        }

        setError(apiErr.message || `Deposit failed (${apiErr.status}). Please try again.`)
        return
      }

      setError(err instanceof Error ? err.message : "Deposit failed. Please try again.")
    } finally {
      if (!submitted) {
        setLoading(false)
      }
    }
  }

  if (submitted && submittedTransaction) {
    const tx = submittedTransaction
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Deposit Processed</h2>
          <p className="text-muted-foreground mt-1">
            The deposit has been processed successfully.
          </p>
        </div>

        {tx.replayed && (
          <Alert variant="info" title="Idempotent replay">
            This request used the same Idempotency-Key as a previous deposit.
            The original result is shown below; no duplicate deposit was made.
          </Alert>
        )}

        <Card>
          <CardHeader title="Deposit Details" />
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Transaction ID
                </p>
                <p className="text-sm font-medium text-foreground font-mono">
                  {tx.transaction_id}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Status
                </p>
                <Badge variant="success">{tx.status}</Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Amount
                </p>
                <p className="text-sm font-medium text-foreground">
                  <Money amount={tx.amount} />
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Fee
                </p>
                <p className="text-sm font-medium text-foreground text-muted-foreground">
                  <Money amount={tx.fee_amount} variant="muted" />
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Total Amount
                </p>
                <p className="text-sm font-medium text-foreground">
                  <Money amount={tx.total_amount} />
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Destination Account ID
                </p>
                <p className="text-sm font-medium text-foreground font-mono">
                  {tx.destination_account_id ?? "—"}
                </p>
              </div>
              <div className="md:col-span-2">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Description
                </p>
                <p className="text-sm text-foreground">
                  {tx.description ?? (
                    <span className="text-muted-foreground">—</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Created At
                </p>
                <p className="text-sm font-medium text-foreground">
                  {tx.created_at}
                </p>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button
              variant="outline"
              onClick={resetForNewDeposit}
              className="w-full md:w-auto"
            >
              <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
              Process Another Deposit
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate(`/employee/transactions/${tx.transaction_id}`)}
              className="w-full md:w-auto"
            >
              <ArrowRight className="h-4 w-4 mr-2" />
              View Transaction Details
            </Button>
          </CardFooter>
        </Card>

        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={() => navigate("/employee/transactions")}
          >
            <ArrowRight className="h-4 w-4 mr-2" />
            View Transaction History
          </Button>
        </div>
      </div>
    )
  }

  if (loading && !submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Banknote className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Processing deposit...</p>
        </div>
      </div>
    )
  }

  const depositFeeInfo = depositFee ? (
    <div className="flex items-center gap-2 p-3 rounded-md bg-green-50 border border-green-100">
      <Banknote className="h-4 w-4 text-green-600" />
      <span className="text-sm text-green-900">
        Configured deposit fee: <Money amount={depositFee} variant="muted" /> (reference only)
      </span>
    </div>
  ) : null

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Process Deposit</h2>
        <p className="text-muted-foreground mt-1">
          Deposit funds into a customer&apos;s account. All amounts are handled as decimal strings.
        </p>
      </div>

      {error && <Alert variant="error" title="Deposit failed">{error}</Alert>}

      <Card>
        <CardHeader
          title="New Deposit"
          description="Enter the destination account ID and amount. The backend validates account eligibility and processes the deposit."
        />
        <CardContent>
          <form id="deposit-form" onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              <AccountPicker
                label="Destination Account"
                value={form.destination_account_id || null}
                onChange={(accountId) => {
                  setForm((prev) => ({
                    ...prev,
                    destination_account_id: accountId ?? "",
                  }))
                  setIdempotencyKey(null)
                  if (fieldErrors.destination_account_id) {
                    setFieldErrors((prev) => {
                      const next = { ...prev }
                      delete next.destination_account_id
                      return next
                    })
                  }
                }}
                disabled={loading}
                error={fieldErrors.destination_account_id}
                helperText="The account to deposit funds into. Preselected from Account Details; search to choose another."
              />

              <div className="flex flex-col gap-1">
                <label htmlFor="amount" className="text-sm font-medium text-foreground">
                  Amount
                </label>
                <Input
                  id="amount"
                  type="text"
                  placeholder="0.00"
                  value={form.amount}
                  onChange={(e) => handleChange("amount", e.target.value)}
                  disabled={loading}
                  error={fieldErrors.amount}
                  helperText="Enter a positive decimal amount (up to 2 decimal places)"
                  maxLength={50}
                />
                {fieldErrors.amount && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.amount}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="description" className="text-sm font-medium text-foreground">
                  Description (optional)
                </label>
                <textarea
                  id="description"
                  rows={2}
                  placeholder="e.g. Cash deposit"
                  value={form.description}
                  onChange={(e) => handleChange("description", e.target.value)}
                  disabled={loading}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  maxLength={255}
                />
                {fieldErrors.description && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.description}
                  </p>
                )}
              </div>
            </div>

            {depositFeeInfo}
          </form>
        </CardContent>
        <CardFooter className="flex justify-between">
          <Button
            variant="outline"
            type="button"
            onClick={resetForNewDeposit}
            disabled={loading}
            className="w-full md:w-auto"
          >
            Clear
          </Button>
          <Button
            form="deposit-form"
            isLoading={loading}
            disabled={loading}
            className="w-full md:w-auto"
          >
            Process Deposit
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
