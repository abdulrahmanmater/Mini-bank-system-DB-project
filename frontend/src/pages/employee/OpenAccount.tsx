import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ArrowRight, Banknote } from "lucide-react"
import { Button } from "../../components/ui/Button"
import { Card, CardContent, CardFooter, CardHeader } from "../../components/ui/Card"
import { Alert } from "../../components/ui/Alert"
import { Badge } from "../../components/ui/Badge"
import { Input } from "../../components/ui/Input"
import { Money } from "../../components/ui/Money"
import { cn } from "../../utils/cn"
import { accountTypesService } from "../../services/account-types.service"
import { accountsService } from "../../services/accounts.service"
import type { AccountType, OpenAccountBody, OpenAccountResponse } from "../../types"

export function OpenAccount() {
  const navigate = useNavigate()
  const [accountTypes, setAccountTypes] = useState<AccountType[]>([])
  const [form, setForm] = useState<OpenAccountBody>({
    customer_id: "",
    account_type_id: "",
  })
  const [loading, setLoading] = useState(false)
  const [typesLoading, setTypesLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [createdAccount, setCreatedAccount] = useState<OpenAccountResponse["account"] | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof OpenAccountBody, string>>>({})

  const loadAccountTypes = useCallback(async () => {
    setTypesLoading(true)
    setError(null)
    try {
      const result = await accountTypesService.list()
      setAccountTypes(result.account_types)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load account types.")
    } finally {
      setTypesLoading(false)
    }
  }, [])

  useEffect(() => {
    loadAccountTypes()
  }, [loadAccountTypes])

  const handleChange = (key: keyof OpenAccountBody, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev }
        delete next[key]
        return next
      })
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setFieldErrors({})

    const body: OpenAccountBody = {
      customer_id: form.customer_id.trim(),
      account_type_id: form.account_type_id.trim(),
    }

    setLoading(true)
    try {
      const result = await accountsService.open(body)
      setCreatedAccount(result.account)
      setSubmitted(true)
    } catch (err) {
      setLoading(false)
      if (err instanceof Error && "status" in err) {
        const apiErr = err as {
          status: number
          message: string
          errors?: Array<{ field: string; message: string }>
        }
        if (apiErr.errors) {
          for (const issue of apiErr.errors) {
            const field = issue.field.replace("body.", "") as keyof OpenAccountBody
            if (field in form) {
              setFieldErrors((prev) => ({ ...prev, [field]: issue.message }))
            }
          }
        }
        setError(apiErr.message || "Failed to open account. Please check your entries.")
        return
      }
      setError(err instanceof Error ? err.message : "Failed to open account. Please try again.")
    } finally {
      if (!submitted) {
        setLoading(false)
      }
    }
  }

  const resetForm = () => {
    setForm({ customer_id: "", account_type_id: "" })
    setSubmitted(false)
    setCreatedAccount(null)
    setError(null)
    setFieldErrors({})
  }

  if (typesLoading && !submitted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Banknote className="mb-3 h-5 w-5 animate-spin" />
          <p className="text-sm">Loading account types...</p>
        </div>
      </div>
    )
  }

  if (submitted && createdAccount) {
    const acc = createdAccount
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Account Opened</h2>
          <p className="text-muted-foreground mt-1">
            The new account has been created successfully.
          </p>
        </div>

        <Card>
          <CardHeader title="New Account Details" />
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Account Number</p>
                <p className="text-sm font-medium text-foreground">
                  {acc.account_number}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Account ID</p>
                <p className="text-sm text-foreground font-mono">
                  {acc.account_id}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Customer ID</p>
                <p className="text-sm text-foreground font-mono">
                  {acc.customer_id}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Account Type</p>
                <p className="text-sm text-foreground">{acc.account_type.name}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Balance</p>
                <p className="text-sm font-medium text-foreground">
                  <Money amount={acc.balance} />
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Status</p>
                <Badge variant="success">{acc.status}</Badge>
              </div>
            </div>
          </CardContent>
          <CardFooter className="flex justify-between">
            <Button variant="outline" onClick={resetForm} className="w-full md:w-auto">
              Open Another Account
            </Button>
            <Button
              variant="outline"
              onClick={() =>
                navigate(`/employee/accounts/${acc.account_id}`)
              }
              className="w-full md:w-auto"
            >
              <ArrowRight className="h-4 w-4 mr-2" />
              View Account Details
            </Button>
          </CardFooter>
        </Card>

        <div className="flex justify-end">
          <Button variant="outline" onClick={() => navigate("/employee/accounts")}>
            Back to Accounts
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Open Account</h2>
        <p className="text-muted-foreground mt-1">
          Open a new bank account for a customer.
        </p>
      </div>

      {error && <Alert variant="error" title="Unable to open account">{error}</Alert>}

      <Card>
        <CardHeader
          title="New Account"
          description="All fields are required. The account number is generated by the server."
        />
        <CardContent>
          <form id="open-account-form" onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2">
              <div className="flex flex-col gap-1">
                <label htmlFor="customer-id" className="text-sm font-medium text-foreground">
                  Customer ID
                </label>
                <Input
                  id="customer-id"
                  type="text"
                  placeholder="e.g. 123"
                  value={form.customer_id}
                  onChange={(e) => handleChange("customer_id", e.target.value)}
                  disabled={loading}
                  error={fieldErrors.customer_id}
                  helperText="The ID of the customer who will own this account"
                />
                {fieldErrors.customer_id && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.customer_id}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="account-type" className="text-sm font-medium text-foreground">
                  Account Type
                </label>
                <select
                  id="account-type"
                  value={form.account_type_id}
                  onChange={(e) => handleChange("account_type_id", e.target.value)}
                  disabled={loading}
                  className={cn(
                    "h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
                    fieldErrors.account_type_id &&
                      "border-destructive focus-visible:ring-destructive",
                  )}
                >
                  <option value="">Select an account type</option>
                  {accountTypes.map((type) => (
                    <option key={type.account_type_id} value={type.account_type_id}>
                      {type.name}
                      {type.description ? ` — ${type.description}` : ""}
                    </option>
                  ))}
                </select>
                {fieldErrors.account_type_id && (
                  <p className="text-sm text-destructive" role="alert">
                    {fieldErrors.account_type_id}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 p-3 rounded-md bg-blue-50 border border-blue-100">
              <Banknote className="h-4 w-4 text-blue-600" />
              <span className="text-sm text-blue-900">
                Account numbers are generated server-side as 16-digit numeric strings.
              </span>
            </div>
          </form>
        </CardContent>
        <CardFooter className="flex justify-between">
          <Button
            variant="outline"
            type="button"
            onClick={resetForm}
            disabled={loading}
            className="w-full md:w-auto"
          >
            Clear
          </Button>
          <Button
            form="open-account-form"
            isLoading={loading}
            disabled={loading}
            className="w-full md:w-auto"
          >
            Open Account
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
