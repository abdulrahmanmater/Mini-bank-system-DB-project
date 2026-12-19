import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Send, ArrowRight, Banknote, CreditCard, Users, ChevronRight, Plus } from "lucide-react"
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

type Step = "source" | "recipient" | "amount" | "review"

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

interface SelectedRecipient {
  beneficiary_id: string
  beneficiary_account_id: string
  beneficiary_account_number: string
  nickname: string | null
  beneficiary_customer_name: string | null
}

export function Transfers() {
  const navigate = useNavigate()
  const [step, setStep] = useState<Step>("source")
  const [accounts, setAccounts] = useState<Account[]>([])
  const [beneficiaries, setBeneficiaries] = useState<SelectedRecipient[]>([])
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
        replayed: boolean
      }
    | null
  >(null)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof TransferFormData, string>>
  >({})
  const [replayNotice, setReplayNotice] = useState<boolean>(false)

  const selectedAccount = accounts.find((a) => a.account_id === form.source_account_id)
  const selectedRecipient = beneficiaries.find(
    (b) => b.beneficiary_account_id === form.destination_account_id,
  )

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
          beneficiary_customer_name: (b as { beneficiary_customer_name?: string | null })
            .beneficiary_customer_name ?? null,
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

  const isSourceSelected = form.source_account_id.length > 0
  const isRecipientSelected = form.destination_account_id.length > 0
  const isAmountValid = form.amount.length > 0

  const goToStep = (next: Step) => {
    setError(null)
    setFieldErrors({})
    setStep(next)
  }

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

  const selectRecipient = (recipient: SelectedRecipient) => {
    setForm((prev) => ({
      ...prev,
      destination_account_id: recipient.beneficiary_account_id,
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
    setStep("source")
    setForm({ ...INITIAL_FORM })
    setIdempotencyKey(generateIdempotencyKey())
    setSubmitted(false)
    setSubmittedTransaction(null)
    setError(null)
    setFieldErrors({})
    setReplayNotice(false)
  }

  const handleSubmit = async (
    event: React.FormEvent | React.MouseEvent,
  ) => {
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
        replayed: false,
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
          <CardHeader title="Transfer Confirmation" />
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
                  Transfer Fee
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
            {tx.replayed && (
              <p className="text-xs text-muted-foreground">
                This result was replayed from a previous request with the same
                Idempotency-Key. No duplicate transfer was created.
              </p>
            )}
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

  if (loading && !submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Banknote className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Processing transfer...</p>
        </div>
      </div>
    )
  }

  const stepLabels: Record<Step, string> = {
    source: "1. Source account",
    recipient: "2. Recipient",
    amount: "3. Amount",
    review: "4. Review & confirm",
  }

  const stepOrder: Step[] = ["source", "recipient", "amount", "review"]
  const currentIndex = stepOrder.indexOf(step)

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

      {/* Stepper */}
      <div className="flex items-center gap-1 text-xs">
        {stepOrder.map((s, i) => (
          <div key={s} className="flex items-center gap-1">
            <div
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-md border font-medium",
                step === s
                  ? "border-primary bg-primary/10 text-primary"
                  : i < currentIndex
                    ? "border-border bg-muted text-muted-foreground"
                    : "border-input text-muted-foreground",
              )}
            >
              <span>{stepLabels[s]}</span>
              {i < stepOrder.length - 1 && (
                <ChevronRight className="h-3 w-3" />
              )}
            </div>
            {i < stepOrder.length - 1 && <div className="h-px w-3 bg-border flex-shrink-0" />}
          </div>
        ))}
      </div>

      <Card>
        {step === "source" && (
          <>
            <CardHeader
              title="Select Source Account"
              description="Choose the account to send funds from."
            />
            <CardContent className="space-y-4">
              {accounts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <Banknote className="mb-3 h-6 w-6 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    No eligible accounts
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    You have no active accounts available for transfers.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-medium text-foreground">
                    Source account
                  </label>
                  <select
                    value={form.source_account_id}
                    onChange={(e) =>
                      handleChange("source_account_id", e.target.value)
                    }
                    disabled={loading}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">Select your account</option>
                    {accounts.map((account) => (
                      <option
                        key={account.account_id}
                        value={account.account_id}
                      >
                        {account.account_number} &middot;{" "}
                        {account.account_type.name} &middot; Available{" "}
                        <Money amount={account.balance} variant="muted" />
                      </option>
                    ))}
                  </select>
                  {!isSourceSelected && !loading && (
                    <p className="text-xs text-muted-foreground">
                      Only active accounts are eligible for transfers.
                    </p>
                  )}
                  {fieldErrors.source_account_id && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.source_account_id}
                    </p>
                  )}
                </div>
              )}
              <div className="flex justify-end">
                <Button
                  disabled={loading || !isSourceSelected}
                  onClick={() => goToStep("recipient")}
                >
                  <ArrowRight className="h-4 w-4 ml-2" />
                  Continue
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {step === "recipient" && (
          <>
            <CardHeader
              title="Select Recipient"
              description="Choose a saved beneficiary. Beneficiaries are managed on your Beneficiaries page."
            />
            <CardContent className="space-y-4">
              {beneficiaries.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center space-y-3">
                  <Users className="mb-3 h-6 w-6 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">
                    No saved beneficiaries
                  </h3>
                  <p className="text-xs text-muted-foreground text-center">
                    Save a beneficiary first, then select it here.
                  </p>
                  <Button
                    onClick={() => {
                      navigate("/customer/beneficiaries")
                    }}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Manage Beneficiaries
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-medium text-foreground">
                    Saved beneficiary
                  </label>
                  <select
                    value={form.destination_account_id || ""}
                    onChange={(e) => {
                      const selected = beneficiaries.find(
                        (b) => b.beneficiary_id === e.target.value,
                      )
                      if (selected) {
                        selectRecipient(selected)
                      }
                    }}
                    disabled={loading}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">Select a beneficiary</option>
                    {beneficiaries.map((b) => (
                      <option
                        key={b.beneficiary_id}
                        value={b.beneficiary_id}
                      >
                        {b.nickname ? `${b.nickname} &middot; ` : ""}{" "}
                        {b.beneficiary_account_number}
                        {b.beneficiary_customer_name && (
                          <>
                            &nbsp;—&nbsp;
                            <span className="font-normal text-muted-foreground">
                              {b.beneficiary_customer_name}
                            </span>
                          </>
                        )}
                      </option>
                    ))}
                  </select>
                  {!isRecipientSelected && !loading && (
                    <p className="text-xs text-muted-foreground">
                      Recipient details are verified against your saved
                      beneficiaries before the transfer is submitted.
                    </p>
                  )}
                  {fieldErrors.destination_account_id && (
                    <p className="text-sm text-destructive" role="alert">
                      {fieldErrors.destination_account_id}
                    </p>
                  )}
                </div>
              )}
              <div className="flex justify-between">
                <Button
                  variant="outline"
                  disabled={loading}
                  onClick={() => goToStep("source")}
                >
                  <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
                  Back
                </Button>
                <Button
                  disabled={loading || !isRecipientSelected}
                  onClick={() => goToStep("amount")}
                >
                  <ArrowRight className="h-4 w-4 ml-2" />
                  Continue
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {step === "amount" && (
          <>
            <CardHeader
              title="Enter Transfer Amount"
              description="Choose how the amount is applied."
            />
            <CardContent className="space-y-4">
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
                  Amount mode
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
                        The recipient receives exactly this amount. The fee is
                        added to your debit.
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
                        The total amount debited from you, including the fee.
                        The recipient receives the remainder.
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
                    "h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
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
                    (reference only; the final fee is calculated by the
                    backend)
                  </span>
                </div>
              )}

              <div className="flex justify-between">
                <Button
                  variant="outline"
                  disabled={loading}
                  onClick={() => goToStep("recipient")}
                >
                  <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
                  Back
                </Button>
                <Button
                  disabled={loading || !isAmountValid}
                  onClick={() => goToStep("review")}
                >
                  <ArrowRight className="h-4 w-4 ml-2" />
                  Continue
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {step === "review" && (
          <>
            <CardHeader
              title="Review Transfer"
              description="Confirm the details below before sending."
            />
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Source Account
                  </p>
                  {selectedAccount && (
                    <>
                      <p className="text-sm font-medium text-foreground">
                        {selectedAccount.account_number}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {selectedAccount.account_type.name} &middot; Available{" "}
                        <Money amount={selectedAccount.balance} variant="muted" />
                      </p>
                    </>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Recipient Account
                  </p>
                  {selectedRecipient && (
                    <>
                      <p className="text-sm font-medium text-foreground">
                        {selectedRecipient.beneficiary_account_number}
                      </p>
                      {selectedRecipient.nickname && (
                        <p className="text-xs text-muted-foreground">
                          {selectedRecipient.nickname}
                        </p>
                      )}
                      {selectedRecipient.beneficiary_customer_name && (
                        <p className="text-xs text-muted-foreground">
                          {selectedRecipient.beneficiary_customer_name}
                        </p>
                      )}
                    </>
                  )}
                </div>
                <div className="md:col-span-2">
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Transfer Amount
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    <Money amount={form.amount || "0.00"} />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Mode:{" "}
                    {form.amount_mode === "RECIPIENT_AMOUNT"
                      ? "Recipient receives exactly this amount."
                      : "Total debited from you, including the fee."}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Transfer Fee
                  </p>
                  <p className="text-sm font-medium text-foreground text-muted-foreground">
                    <Money amount={transferFee ?? "0.00"} variant="muted" />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Configured fee (reference only). The final fee is calculated
                    by the backend when you confirm.
                  </p>
                </div>
                <div className="md:col-span-2">
                  <p className="text-xs text-muted-foreground uppercase tracking-wider">
                    Total Debit
                  </p>
                  <p className="text-sm font-medium text-foreground text-destructive">
                    Confirmed by the backend on submission
                  </p>
                  <p className="text-xs text-muted-foreground">
                    The authoritative total debit is calculated by the backend
                    based on your amount and mode, and shown on the confirmation
                    screen after submission.
                  </p>
                </div>
              </div>

              <div className="bg-muted/50 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">
                  By confirming, you authorize the transfer of funds from your
                  source account to the recipient account shown above. Amounts
                  are calculated by the backend; no financial math is performed
                  in this screen.
                </p>
              </div>

              <div className="flex justify-between">
                <Button
                  variant="outline"
                  disabled={loading}
                  onClick={() => goToStep("amount")}
                >
                  <ArrowRight className="h-4 w-4 mr-2" rotate={180} />
                  Back
                </Button>
                <Button
                  isLoading={loading}
                  disabled={
                    loading ||
                    !isRecipientSelected ||
                    !isSourceSelected ||
                    !isAmountValid
                  }
                  onClick={handleSubmit}
                >
                  <Send className="h-4 w-4 mr-2" />
                  Confirm Transfer
                </Button>
              </div>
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
            </CardFooter>
          </>
        )}
      </Card>
    </div>
  )
}
