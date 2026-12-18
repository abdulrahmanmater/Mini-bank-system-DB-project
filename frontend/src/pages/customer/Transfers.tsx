import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Send, ArrowRight, Banknote, CreditCard } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Input } from "../../components/ui/Input"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Money } from "../../components/ui/Money"
import { cn } from "../../utils/cn"
import { accountsService } from "../../services/accounts.service"
import { beneficiariesService } from "../../services/beneficiaries.service"
import { feesService } from "../../services/fees.service"
import { transactionsService } from "../../services/transactions.service"
import type { Account, TransferAmountMode, TransferRequest } from "../../types"

function generateIdempotencyKey(): string {
  return crypto.randomUUID()
}

interface TransferFormData {
  source_account_id: string
  destination_account_id: string
  amount: string
  amount_mode: TransferAmountMode
  description: string
}

const INITIAL_FORM: TransferFormData = {
  source_account_id: "",
  destination_account_id: "",
  amount: "",
  amount_mode: "RECIPIENT_AMOUNT",
  description: "",
}

export function Transfers() {
  const navigate = useNavigate()
  const [accounts, setAccounts] = useState<Account[]>([])
  const [beneficiaries, setBeneficiaries] = useState<
    Array<{
      beneficiary_id: string
      beneficiary_account_number: string
      beneficiary_account_id: string
      nickname: string | null
    }>
  >([])
  const [transferFee, setTransferFee] = useState<string | null>(null)
  const [form, setForm] = useState<TransferFormData>({ ...INITIAL_FORM })
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submittedTransaction, setSubmittedTransaction] = useState<
    | {
        transaction_id: string
        amount: string
        fee_amount: string
        total_amount: string
        status: string
        created_at: string
      }
    | null
  >(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof TransferFormData, string>>
  >({})
  const [replayNotice, setReplayNotice] = useState<boolean>(false)

  const loadAccounts = useCallback(async () => {
    try {
      const result = await accountsService.list({ page_size: 100 })
      setAccounts(result.items.filter((a) => a.status === "ACTIVE"))
    } catch {
      setAccounts([])
    }
  }, [])

  const loadBeneficiaries = useCallback(async () => {
    try {
      const result = await beneficiariesService.list({ page_size: 100 })
      setBeneficiaries(
        result.items.map((b) => ({
          beneficiary_id: b.beneficiary_id,
          beneficiary_account_number: b.beneficiary_account_number,
          beneficiary_account_id: b.beneficiary_account_id,
          nickname: b.nickname,
        })),
      )
    } catch {
      setBeneficiaries([])
    }
  }, [])

  const loadFees = useCallback(async () => {
    try {
      const result = await feesService.list()
      const transferFeeRecord = result.fees.find(
        (f) => f.transaction_type === "TRANSFER",
      )
      setTransferFee(transferFeeRecord?.fee_amount ?? null)
    } catch {
      setTransferFee(null)
    }
  }, [])

  useEffect(() => {
    loadAccounts()
    loadBeneficiaries()
    loadFees()
  }, [loadAccounts, loadBeneficiaries, loadFees])

  const handleChange = (
    key: keyof TransferFormData,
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

  const handleAmountModeChange = (mode: TransferAmountMode) => {
    setForm((prev) => ({ ...prev, amount_mode: mode }))
    setIdempotencyKey(null)
    if (fieldErrors.amount_mode) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next.amount_mode
        return next
      })
    }
  }

  const selectBeneficiary = (beneficiary: {
    beneficiary_id: string
    beneficiary_account_number: string
    beneficiary_account_id: string
    nickname: string | null
  }) => {
    setForm((prev) => ({
      ...prev,
      destination_account_id: beneficiary.beneficiary_account_id,
    }))
    if (fieldErrors.destination_account_id) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next.destination_account_id
        return next
      })
    }
  }

  const resetForNewTransfer = () => {
    setForm({ ...INITIAL_FORM })
    setIdempotencyKey(generateIdempotencyKey())
    setSubmitted(false)
    setSubmittedTransaction(null)
    setError(null)
    setFieldErrors({})
    setReplayNotice(false)
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setFieldErrors({})
    setReplayNotice(false)

    const rawMode = form.amount_mode
    const amountMode: TransferAmountMode =
      rawMode === "RECIPIENT_AMOUNT" || rawMode === "TOTAL_DEBIT"
        ? rawMode
        : "RECIPIENT_AMOUNT"

    const body: TransferRequest = {
      source_account_id: form.source_account_id,
      destination_account_id: form.destination_account_id,
      amount: form.amount,
      amount_mode: amountMode,
      description: form.description || undefined,
    }

    const key = idempotencyKey ?? generateIdempotencyKey()
    setIdempotencyKey(key)
    setLoading(true)

    try {
      const response = await transactionsService.transfer(body, key)
      const tx = response.transaction
      setSubmitted(true)
      setSubmittedTransaction({
        transaction_id: tx.transaction_id,
        amount: tx.amount,
        fee_amount: tx.fee_amount,
        total_amount: tx.total_amount,
        status: tx.status,
        created_at: tx.created_at,
      })
    } catch (err) {
      setLoading(false)
      if (err instanceof Error && "status" in err) {
        const status = (err as { status: number }).status
        const apiErr = err as {
          status: number
          message: string
          errors?: Array<{ field: string; message: string }>
        }

        if (status === 400) {
          if (apiErr.errors) {
            for (const issue of apiErr.errors) {
              const field = issue.field.replace("body.", "") as keyof TransferFormData
              if (field in INITIAL_FORM) {
                setFieldErrors((prev) => ({ ...prev, [field]: issue.message }))
              }
            }
          }
          setError(apiErr.message || "Invalid transfer request. Please check your entries.")
          return
        }

        if (status === 409) {
          if (apiErr.errors && apiErr.errors.some((e) => e.field === "headers.idempotency-key")) {
            setReplayNotice(true)
            setError("This transfer was already processed. The previous result is shown below.")
            setLoading(false)
            return
          }
          setError(apiErr.message || "This transfer could not be completed due to a conflict with your account state.")
          return
        }

        if (status === 403) {
          setError(apiErr.message || "You are not authorized to perform this transfer. Your account may be suspended or you may not own the source account.")
          return
        }

        if (status === 404) {
          setError(apiErr.message || "The source or destination account was not found.")
          return
        }

        setError(apiErr.message || `Transfer failed (${status}). Please try again.`)
        return
      }

      setError(err instanceof Error ? err.message : "Transfer failed. Please try again.")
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
          <h2 className="text-2xl font-bold tracking-tight">Transfer Sent</h2>
          <p className="text-muted-foreground mt-1">
            Your transfer has been processed successfully.
          </p>
        </div>

        {replayNotice && (
          <Alert variant="info" title="Idempotent replay">
            This request used the same Idempotency-Key as a previous transfer.
            The original result is shown below; no duplicate transfer was made.
          </Alert>
        )}

        <Card>
          <CardHeader title="Transfer Details" />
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
                  Amount Sent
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
              <div className="md:col-span-2">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">
                  Total Debit
                </p>
                <p className="text-sm font-medium text-foreground text-destructive">
                  <Money amount={tx.total_amount} variant="negative" />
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
          <CardFooter>
            <Button
              variant="outline"
              onClick={resetForNewTransfer}
              className="w-full"
            >
              <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
              Send Another Transfer
            </Button>
          </CardFooter>
        </Card>

        <div className="flex justify-end">
          <Button
            variant="outline"
            onClick={() => navigate("/customer/transactions")}
          >
            <ArrowRight className="h-4 w-4 mr-2" />
            View Transaction History
          </Button>
        </div>
      </div>
    )
  }

  const eligibleAccounts = accounts.filter((a) => a.status === "ACTIVE")

  if (loading && !submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Banknote className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading transfer form...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Transfer Money</h2>
        <p className="text-muted-foreground mt-1">
          Send funds from one of your accounts to another account.
        </p>
      </div>

      {error && (
        <Alert variant="error" title="Transfer failed">
          {error}
        </Alert>
      )}

      <Card>
        <CardHeader
          title="New Transfer"
          description="All amounts are handled as decimal strings. The backend calculates the final fee and totals authoritatively."
        />
        <CardContent>
          {error && (
            <Alert variant="error" title="Transfer failed">
              {error}
            </Alert>
          )}
          <form
            id="transfer-form"
            onSubmit={handleSubmit}
            className="space-y-5"
            onReset={resetForNewTransfer}
          >
            <div className="grid gap-5 md:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="source-account" className="text-sm font-medium text-foreground">
                  Source Account
                </label>
                <select
                  id="source-account"
                  value={form.source_account_id}
                  onChange={(e) =>
                    handleChange("source_account_id", e.target.value)
                  }
                  disabled={loading}
                  className={cn(
                    "h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
                    fieldErrors.source_account_id &&
                      "border-destructive focus-visible:ring-destructive",
                  )}
                >
                  <option value="">Select your account</option>
                  {eligibleAccounts.map((account) => (
                    <option
                      key={account.account_id}
                      value={account.account_id}
                    >
                      {account.account_number} — {account.account_type.name} ({account.balance})
                    </option>
                  ))}
                </select>
                {fieldErrors.source_account_id && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.source_account_id}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="destination-account" className="text-sm font-medium text-foreground">
                  Destination Account ID
                </label>
                <div className="relative">
                  <Input
                    id="destination-account"
                    type="text"
                    placeholder="e.g. 77"
                    value={form.destination_account_id}
                    onChange={(e) =>
                      handleChange("destination_account_id", e.target.value)
                    }
                    disabled={loading}
                    error={fieldErrors.destination_account_id}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  The ID of the destination account (not the account number).
                </p>
                {fieldErrors.destination_account_id && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.destination_account_id}
                  </p>
                )}
              </div>
            </div>

            {beneficiaries.length > 0 && (
              <div className="flex flex-col gap-1">
                <label htmlFor="saved-beneficiary" className="text-sm font-medium text-foreground">
                  Or select a saved beneficiary
                </label>
                <select
                  id="saved-beneficiary"
                  value=""
                  onChange={(e) => {
                    const selected = beneficiaries.find(
                      (b) => b.beneficiary_id === e.target.value,
                    )
                    if (selected) {
                      selectBeneficiary(selected)
                    }
                  }}
                  disabled={loading}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">Select a beneficiary</option>
                  {beneficiaries.map((b) => (
                    <option key={b.beneficiary_id} value={b.beneficiary_id}>
                      {b.nickname ? `${b.nickname}` : ""} — {b.beneficiary_account_number}
                    </option>
                  ))}
                </select>
              </div>
            )}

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
              />
              {fieldErrors.amount && (
                <p className="text-sm text-destructive" role="alert">
                  {fieldErrors.amount}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="amount-mode" className="text-sm font-medium text-foreground">
                Amount Mode
              </label>
              <div className="grid gap-2">
                <label className={cn("flex items-center gap-2 rounded-md border p-2", fieldErrors.amount_mode && "border-destructive")}>
                  <input
                    type="radio"
                    name="amount_mode"
                    value="RECIPIENT_AMOUNT"
                    checked={form.amount_mode === "RECIPIENT_AMOUNT"}
                    onChange={() => handleAmountModeChange("RECIPIENT_AMOUNT")}
                    disabled={loading}
                  />
                  <div>
                    <span className="text-sm font-medium text-foreground">
                      Recipient Amount
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Recipient receives exactly this amount. Fee added to your debit.
                    </p>
                  </div>
                </label>
                <label className={cn("flex items-center gap-2 rounded-md border p-2", fieldErrors.amount_mode && "border-destructive")}>
                  <input
                    type="radio"
                    name="amount_mode"
                    value="TOTAL_DEBIT"
                    checked={form.amount_mode === "TOTAL_DEBIT"}
                    onChange={() => handleAmountModeChange("TOTAL_DEBIT")}
                    disabled={loading}
                  />
                  <div>
                    <span className="text-sm font-medium text-foreground">
                      Total Debit
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Total amount debited from you. Fee deducted; recipient receives the remainder.
                    </p>
                  </div>
                </label>
              </div>
              {fieldErrors.amount_mode && (
                <p className="text-sm text-destructive" role="alert">
                  {fieldErrors.amount_mode}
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
                placeholder="e.g. Rent payment"
                value={form.description}
                onChange={(e) => handleChange("description", e.target.value)}
                disabled={loading}
                className={cn(
                  "h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
                  fieldErrors.description &&
                    "border-destructive focus-visible:ring-destructive",
                )}
                maxLength={255}
              />
              {fieldErrors.description && (
                <p className="text-sm text-destructive" role="alert">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            {transferFee && (
              <div className="flex items-center gap-2 p-3 rounded-md bg-amber-50 border border-amber-100">
                <CreditCard className="h-4 w-4 text-amber-600" />
                <span className="text-sm text-amber-900">
                  Configured transfer fee:{" "}
                  <Money amount={transferFee} variant="muted" />{" "}
                  (reference only; the backend calculates the final fee)
                </span>
              </div>
            )}
          </form>
        </CardContent>
        <CardFooter className="flex justify-between">
          <Button
            variant="outline"
            type="button"
            onClick={resetForNewTransfer}
            disabled={loading}
            className="w-full md:w-auto"
          >
            Clear
          </Button>
          <Button
            form="transfer-form"
            isLoading={loading}
            disabled={loading}
            className="w-full md:w-auto"
          >
            <Send className="h-4 w-4 mr-2" />
            Transfer Funds
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
